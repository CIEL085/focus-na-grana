-- Automações (Etapa 7): tabelas que o N8N e o app compartilham.
--
-- Quem escreve o quê:
--   notification_settings  a pessoa (app); o N8N só lê (via service_role).
--   notifications          só o N8N (service_role); a pessoa só lê o histórico.
--   fox_messages           só o N8N grava; a pessoa lê, marca como lida (read_at) e apaga.
--   import_jobs            a pessoa cria (status 'pending') e pode pedir nova tentativa; o N8N avança o status.
--   import_rows            só o N8N grava; a pessoa revisa (categoria, descrição, selected) e apaga linhas.
-- O N8N usa a chave service_role (ignora a RLS) e NUNCA grava em `transactions`.
--
-- Depende do schema principal (agente `banco`, migrations 2026121710xxxx): `public.set_updated_at()`, `categories` e
-- `accounts` (ambas com `unique (user_id, id)` para a FK composta, planejamento §3.1) e a publicação `supabase_realtime`.

-- --------------------------------------------------------------------------- notification_settings
-- Uma linha por pessoa, criada pelo app quando ela abre as configurações de automação. Sem linha = tudo desligado.
create table public.notification_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Canais. O e-mail de destino é o do login (auth.users); o Telegram precisa do chat id.
  email_enabled boolean not null default true,
  telegram_enabled boolean not null default false,
  telegram_chat_id text check (telegram_chat_id is null or telegram_chat_id ~ '^-?[0-9]{1,20}$'),
  -- Alertas de vencimento: antecedência em dias e hora local (fuso de profiles.timezone) do envio.
  alerts_enabled boolean not null default true,
  lead_days smallint not null default 3 check (lead_days between 0 and 30),
  alert_hour smallint not null default 8 check (alert_hour between 0 and 23),
  -- Dicas do Fox por IA: manda só totais por categoria a um LLM; por isso começa desligado.
  ai_tips_enabled boolean not null default false,
  -- Rentabilidade: o N8N altera `investments.current_amount`; por isso começa desligado.
  yield_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Telegram ligado exige o chat id.
  constraint notification_settings_telegram_needs_chat check (not telegram_enabled or telegram_chat_id is not null)
);

create trigger notification_settings_updated_at
  before update on public.notification_settings
  for each row execute function public.set_updated_at();

alter table public.notification_settings enable row level security;

create policy notification_settings_select on public.notification_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_settings_insert on public.notification_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_settings_update on public.notification_settings
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_settings_delete on public.notification_settings
  for delete to authenticated using (user_id = (select auth.uid()));

-- --------------------------------------------------------------------------- notifications
-- Histórico. A linha é gravada ANTES do envio (reserva); o `unique` impede o mesmo alerta duas vezes.
-- `dedupe_key` dos alertas de vencimento: 'due-digest:<data local>' (um resumo por dia e canal).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('due_alert')),
  channel text not null check (channel in ('email', 'telegram')),
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),
  title text not null check (char_length(title) <= 200),
  body text not null check (char_length(body) <= 4000),
  payload jsonb not null default '{}'::jsonb,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint notifications_dedupe unique (user_id, channel, dedupe_key)
);

create index notifications_user_sent_idx on public.notifications (user_id, sent_at desc);

alter table public.notifications enable row level security;

-- A pessoa só lê. Gravar é com o N8N (service_role ignora a RLS).
create policy notifications_select on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

-- --------------------------------------------------------------------------- fox_messages
-- Dicas geradas por IA, mostradas pelo Fox junto das dicas fixas. Uma leva por semana (`week` = '2026-W51').
create table public.fox_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week text not null check (week ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  position smallint not null check (position between 1 and 5),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 400),
  -- Estado do Fox sugerido (mesma lista de MascotState); sem CHECK para a lista poder crescer no front.
  mascot_state text check (mascot_state is null or char_length(mascot_state) <= 20),
  model text check (model is null or char_length(model) <= 80),
  read_at timestamptz,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  constraint fox_messages_week_position unique (user_id, week, position)
);

create index fox_messages_user_created_idx on public.fox_messages (user_id, created_at desc);

alter table public.fox_messages enable row level security;

create policy fox_messages_select on public.fox_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy fox_messages_update on public.fox_messages
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy fox_messages_delete on public.fox_messages
  for delete to authenticated using (user_id = (select auth.uid()));

-- A pessoa só pode mexer em `read_at` (o texto vem da IA).
revoke update on public.fox_messages from anon, authenticated;
grant update (read_at) on public.fox_messages to authenticated;

-- --------------------------------------------------------------------------- import_jobs
-- Fluxo: o app envia o arquivo para o Storage (`extratos/<user_id>/<arquivo>`) e cria o job 'pending'.
-- O N8N reserva ('processing'), lê e grava `import_rows` ('ready') ou marca 'error'.
-- A pessoa revisa e confirma no app (RPC do agente `sync`), que marca 'confirmed'.
create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('csv', 'ofx')),
  -- Caminho dentro do bucket `extratos`; sempre começa com a pasta da própria pessoa.
  storage_path text not null check (char_length(storage_path) <= 300),
  original_name text check (original_name is null or char_length(original_name) <= 200),
  -- Conta de destino dos lançamentos (opcional aqui; a confirmação decide).
  account_id uuid,
  status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'error', 'confirmed')),
  error_message text check (error_message is null or char_length(error_message) <= 500),
  rows_count integer not null default 0 check (rows_count >= 0),
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint import_jobs_user_id_id_key unique (user_id, id),
  constraint import_jobs_path_in_own_folder check (starts_with(storage_path, user_id::text || '/')),
  constraint import_jobs_account_fk foreign key (user_id, account_id)
    references public.accounts (user_id, id) on delete set null (account_id)
);

create index import_jobs_user_created_idx on public.import_jobs (user_id, created_at desc);
-- O N8N busca por status a cada minuto.
create index import_jobs_status_idx on public.import_jobs (status, created_at) where status in ('pending', 'processing');
create index import_jobs_account_idx on public.import_jobs (user_id, account_id) where account_id is not null;

create trigger import_jobs_updated_at
  before update on public.import_jobs
  for each row execute function public.set_updated_at();

alter table public.import_jobs enable row level security;

create policy import_jobs_select on public.import_jobs
  for select to authenticated using (user_id = (select auth.uid()));
-- Só nasce 'pending': 'ready' e 'processing' são do N8N.
create policy import_jobs_insert on public.import_jobs
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and error_message is null and rows_count = 0);
-- A pessoa só mexe no status: pedir nova tentativa ('pending') ou confirmar ('confirmed').
create policy import_jobs_update on public.import_jobs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and status in ('pending', 'confirmed'));
create policy import_jobs_delete on public.import_jobs
  for delete to authenticated using (user_id = (select auth.uid()));

revoke update on public.import_jobs from anon, authenticated;
grant update (status) on public.import_jobs to authenticated;

-- --------------------------------------------------------------------------- import_rows
-- Linhas normalizadas aguardando a revisão da pessoa. Dinheiro em centavos COM SINAL (negativo = saída).
create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  job_id uuid not null,
  position integer not null check (position >= 0),
  date date not null,
  description text not null check (char_length(description) between 1 and 200),
  amount bigint not null check (amount <> 0),
  -- Id da linha no extrato (FITID do OFX), quando existe: ajuda a detectar duplicatas na confirmação.
  external_id text check (external_id is null or char_length(external_id) <= 100),
  category_id uuid,
  selected boolean not null default true,
  created_at timestamptz not null default now(),
  constraint import_rows_job_position unique (job_id, position),
  constraint import_rows_job_fk foreign key (user_id, job_id)
    references public.import_jobs (user_id, id) on delete cascade,
  constraint import_rows_category_fk foreign key (user_id, category_id)
    references public.categories (user_id, id) on delete set null (category_id)
);

create index import_rows_user_idx on public.import_rows (user_id);
create index import_rows_category_idx on public.import_rows (user_id, category_id) where category_id is not null;

alter table public.import_rows enable row level security;

create policy import_rows_select on public.import_rows
  for select to authenticated using (user_id = (select auth.uid()));
create policy import_rows_update on public.import_rows
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy import_rows_delete on public.import_rows
  for delete to authenticated using (user_id = (select auth.uid()));

-- Na revisão a pessoa ajusta só categoria, descrição e se a linha entra; data e valor vêm do extrato.
revoke update on public.import_rows from anon, authenticated;
grant update (category_id, description, selected) on public.import_rows to authenticated;

-- ---------------------------------------------------------------------------- Realtime
-- O app acompanha o status do extrato (pending -> ready) e as dicas novas sem recarregar (mesmo critério do schema
-- principal: a publicação respeita a RLS e só existe no Supabase de verdade).
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['import_jobs', 'import_rows', 'fox_messages', 'notification_settings'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
