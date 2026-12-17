-- Funções chamadas pelo N8N (RPC do PostgREST) com a chave service_role.
--
-- Todas são `security definer` (leem dados de várias pessoas) e por isso:
--   * `set search_path = ''` e nomes totalmente qualificados;
--   * `revoke execute ... from public, anon, authenticated` + `grant execute ... to service_role`:
--     nem o navegador nem outra pessoa logada consegue chamá-las.
-- O N8N NUNCA grava em `transactions`. A confirmação do extrato (criar lançamentos a partir de
-- `import_rows`) é uma RPC `security invoker` do agente `sync`; contrato esperado em docs/fase-2/agentes/automacoes.md.

-- ============================================================================ quem recebe automações
-- Uma linha por pessoa que ligou ao menos uma automação, já com e-mail do login e fuso.
create or replace function public.n8n_notification_targets()
returns table (
  user_id uuid,
  email text,
  timezone text,
  email_enabled boolean,
  telegram_enabled boolean,
  telegram_chat_id text,
  alerts_enabled boolean,
  lead_days integer,
  alert_hour integer,
  ai_tips_enabled boolean,
  yield_enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id,
         u.email::text,
         coalesce(p.timezone, 'America/Sao_Paulo'),
         s.email_enabled,
         s.telegram_enabled,
         s.telegram_chat_id,
         s.alerts_enabled,
         s.lead_days::integer,
         s.alert_hour::integer,
         s.ai_tips_enabled,
         s.yield_enabled
  from public.notification_settings s
  join auth.users u on u.id = s.user_id
  left join public.profiles p on p.id = s.user_id
  where s.alerts_enabled or s.ai_tips_enabled or s.yield_enabled
$$;

-- ============================================================================ alertas de vencimento
-- Itens que vencem nos próximos `p_days` dias ou atrasaram (até 30 dias) de UMA pessoa. `p_today` é a data
-- LOCAL dela (o N8N calcula pelo fuso). Devolve um objeto:
--   { user_id, today, count, total, items: [{ type, ref_id, label, due_date, amount, days_left }] }
-- `days_left` negativo = atrasado. `type` = 'transaction' | 'invoice'.
--
-- * Lançamento: `status = 'pending'`, despesa (kind <> 'income'), fora do crédito (no crédito quem vence é a
--   fatura). O vencimento é `date`.
-- * Fatura (replica src/lib/invoices.ts): soma dos lançamentos de crédito por (card_id, invoice_month) sem
--   pagamento em `invoice_payments`. Regra do mês = a mais recente de `card_rules` com
--   from_invoice_month <= invoice_month (sem nenhuma, vale a do cartão). Fechamento = closing_day do mês da
--   fatura; vencimento = due_day do mesmo mês se due_day > closing_day, senão do mês seguinte; dia 31 em mês
--   curto vira o último dia. Só entra fatura já FECHADA (hoje >= fechamento) e com total > 0: antes disso o
--   total ainda muda. Se mudar a regra em src/lib/invoices.ts, mude aqui também.
create or replace function public.n8n_due_digest(p_user_id uuid, p_today date, p_days integer default 3)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with tx as (
    select 'transaction'::text as item_type,
           t.id::text as ref_id,
           t.description as label,
           t.date as due_date,
           t.amount::bigint as amount
    from public.transactions t
    where t.user_id = p_user_id
      and t.status = 'pending'
      and t.kind <> 'income'
      and t.payment_method <> 'credit'
      and t.date between p_today - 30 and p_today + least(greatest(p_days, 0), 30)
  ),
  inv_total as (
    select t.card_id, t.invoice_month, sum(t.amount)::bigint as total
    from public.transactions t
    where t.user_id = p_user_id
      and t.payment_method = 'credit'
      and t.card_id is not null
      and t.invoice_month is not null
      and not exists (
        select 1
        from public.invoice_payments ip
        where ip.user_id = t.user_id and ip.card_id = t.card_id and ip.invoice_month = t.invoice_month
      )
    group by t.card_id, t.invoice_month
  ),
  inv_rule as (
    select it.card_id,
           it.invoice_month,
           it.total,
           c.nickname,
           to_date(it.invoice_month || '-01', 'YYYY-MM-DD') as m0,
           coalesce(r.closing_day, c.closing_day) as closing_day,
           coalesce(r.due_day, c.due_day) as due_day
    from inv_total it
    join public.cards c on c.user_id = p_user_id and c.id = it.card_id
    left join lateral (
      select cr.closing_day, cr.due_day
      from public.card_rules cr
      where cr.user_id = p_user_id and cr.card_id = it.card_id and cr.from_invoice_month <= it.invoice_month
      order by cr.from_invoice_month desc
      limit 1
    ) r on true
  ),
  inv_due_month as (
    select ir.*,
           case when ir.due_day > ir.closing_day then ir.m0 else (ir.m0 + interval '1 month')::date end as due_m0
    from inv_rule ir
  ),
  inv as (
    select 'invoice'::text as item_type,
           d.card_id::text || ':' || d.invoice_month as ref_id,
           'Fatura ' || d.nickname as label,
           (d.due_m0 + (least(d.due_day, extract(day from (d.due_m0 + interval '1 month' - interval '1 day'))::integer) - 1))::date as due_date,
           d.total as amount,
           (d.m0 + (least(d.closing_day, extract(day from (d.m0 + interval '1 month' - interval '1 day'))::integer) - 1))::date as closing_date
    from inv_due_month d
    where d.total > 0
  ),
  items as (
    select item_type, ref_id, label, due_date, amount from tx
    union all
    select item_type, ref_id, label, due_date, amount
    from inv
    where p_today >= closing_date
      and due_date between p_today - 30 and p_today + least(greatest(p_days, 0), 30)
  )
  select jsonb_build_object(
    'user_id', p_user_id,
    'today', p_today,
    'count', count(*),
    'total', coalesce(sum(amount), 0),
    'items', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'type', item_type,
          'ref_id', ref_id,
          'label', label,
          'due_date', due_date,
          'amount', amount,
          'days_left', due_date - p_today
        )
        order by due_date, label
      ),
      '[]'::jsonb
    )
  )
  from items
$$;

-- Reserva o envio (dedupe): `claimed = true` só para quem inseriu primeiro. O N8N envia SÓ quando claimed.
create or replace function public.n8n_claim_notification(
  p_user_id uuid,
  p_channel text,
  p_dedupe_key text,
  p_title text,
  p_body text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (user_id, kind, channel, dedupe_key, title, body, payload)
  values (
    p_user_id, 'due_alert', p_channel, p_dedupe_key, left(p_title, 200), left(p_body, 4000),
    coalesce(p_payload, '{}'::jsonb)
  )
  on conflict (user_id, channel, dedupe_key) do nothing
  returning id into v_id;
  return jsonb_build_object('claimed', v_id is not null, 'id', v_id);
end;
$$;

-- Envio falhou: libera a reserva para a próxima rodada tentar de novo.
create or replace function public.n8n_release_notification(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notifications where id = p_id
$$;

-- ============================================================================ dicas do Fox por IA
-- SÓ totais por categoria do período [p_from, p_to] de UMA pessoa (nunca descrições; planejamento §6):
--   { user_id, from, to, has_tips_for_week, income_total, expense_total,
--     categories: [{ name, kind, total }] }   -- kind = tipo da categoria; total em centavos, maior primeiro
-- Compras no crédito entram pela data da compra (como nos relatórios do app).
create or replace function public.n8n_category_totals(p_user_id uuid, p_from date, p_to date, p_week text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with totals as (
    select c.name, c.kind, sum(t.amount)::bigint as total
    from public.transactions t
    join public.categories c on c.user_id = t.user_id and c.id = t.category_id
    where t.user_id = p_user_id and t.date between p_from and p_to
    group by c.id, c.name, c.kind
  )
  select jsonb_build_object(
    'user_id', p_user_id,
    'from', p_from,
    'to', p_to,
    'has_tips_for_week', exists (
      select 1 from public.fox_messages m where m.user_id = p_user_id and m.week = p_week
    ),
    'income_total', coalesce(sum(total) filter (where kind = 'income'), 0),
    'expense_total', coalesce(sum(total) filter (where kind = 'expense'), 0),
    'categories', coalesce(
      jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'total', total) order by total desc),
      '[]'::jsonb
    )
  )
  from totals
$$;

-- ============================================================================ importação de extrato
-- Reserva até `p_limit` jobs: 'pending' (ou 'processing' parado há mais de 15 minutos, caso o N8N tenha caído)
-- viram 'processing'. `for update skip locked` garante que duas execuções nunca pegam o mesmo job.
create or replace function public.n8n_claim_import_jobs(p_limit integer default 5)
returns table (id uuid, user_id uuid, kind text, storage_path text, original_name text, account_id uuid)
language sql
security definer
set search_path = ''
as $$
  update public.import_jobs j
  set status = 'processing', claimed_at = now(), error_message = null
  where j.id in (
    select s.id
    from public.import_jobs s
    where s.status = 'pending'
       or (s.status = 'processing' and s.claimed_at < now() - interval '15 minutes')
    order by s.created_at
    limit greatest(1, least(coalesce(p_limit, 5), 20))
    for update skip locked
  )
  returning j.id, j.user_id, j.kind, j.storage_path, j.original_name, j.account_id
$$;

-- Grava as linhas lidas e põe o job em 'ready'. `p_rows` = [{ date: 'YYYY-MM-DD', description, amount (centavos
-- com sinal), external_id? }] em ordem de extrato. Substitui linhas de uma tentativa anterior do mesmo job.
-- Sugere categoria pelo histórico da própria pessoa: a mais usada para a mesma descrição, com o tipo certo
-- (saída -> despesa, entrada -> receita) e não arquivada. Devolve quantas linhas gravou.
create or replace function public.n8n_save_import_rows(p_job_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_count integer;
begin
  select j.user_id into v_user
  from public.import_jobs j
  where j.id = p_job_id and j.status = 'processing'
  for update;
  if v_user is null then
    raise exception 'Importação não encontrada ou fora de processamento.' using errcode = 'P0C01';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0
     or jsonb_array_length(p_rows) > 5000 then
    raise exception 'O extrato precisa ter entre 1 e 5000 linhas.' using errcode = 'P0V01', hint = 'rows';
  end if;

  delete from public.import_rows where job_id = p_job_id;

  with src as (
    select (e.ord - 1)::integer as position,
           (e.item ->> 'date')::date as date,
           left(trim(e.item ->> 'description'), 200) as description,
           ((e.item ->> 'amount')::numeric)::bigint as amount,
           left(e.item ->> 'external_id', 100) as external_id
    from jsonb_array_elements(p_rows) with ordinality as e(item, ord)
  ),
  hist as (
    select distinct on (lower(t.description), c.kind) lower(t.description) as d, c.kind, t.category_id
    from public.transactions t
    join public.categories c on c.user_id = t.user_id and c.id = t.category_id
    where t.user_id = v_user and not c.archived
    group by lower(t.description), c.kind, t.category_id
    order by lower(t.description), c.kind, count(*) desc
  )
  insert into public.import_rows (user_id, job_id, position, date, description, amount, external_id, category_id)
  select v_user, p_job_id, s.position, s.date, s.description, s.amount, s.external_id, h.category_id
  from src s
  left join hist h
    on h.d = lower(s.description)
   and h.kind = case when s.amount < 0 then 'expense' else 'income' end;

  get diagnostics v_count = row_count;

  update public.import_jobs
  set status = 'ready', rows_count = v_count, error_message = null, claimed_at = null
  where id = p_job_id;
  return v_count;
end;
$$;

-- Marca o job como 'error' com uma mensagem que a pessoa consegue entender.
create or replace function public.n8n_fail_import_job(p_job_id uuid, p_message text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.import_jobs
  set status = 'error', error_message = left(coalesce(p_message, 'Não consegui ler este arquivo.'), 500), claimed_at = null
  where id = p_job_id and status = 'processing'
$$;

-- ============================================================================ rentabilidade
-- Investimentos com indexador de quem ligou a automação.
create or replace function public.n8n_yield_investments()
returns table (
  id uuid,
  user_id uuid,
  current_amount bigint,
  yield_index text,
  yield_rate numeric,
  yield_updated_at date
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.user_id, i.current_amount::bigint, i.yield_index, i.yield_rate, i.yield_updated_at
  from public.investments i
  join public.notification_settings s on s.user_id = i.user_id and s.yield_enabled
  where i.yield_index is not null
$$;

-- Aplica os novos valores. `p_updates` = [{ id, current_amount (centavos), date: 'YYYY-MM-DD' }], `date` = data
-- da taxa usada. Idempotente: só atualiza quem tem `yield_updated_at` nulo ou anterior a `date`, então rodar
-- duas vezes no mesmo dia (ou no fim de semana, quando a última taxa não muda) não rende duas vezes.
-- Devolve quantos investimentos mudaram.
create or replace function public.n8n_apply_yields(p_updates jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_updates is null or jsonb_typeof(p_updates) <> 'array' then
    return 0;
  end if;
  with u as (
    select (e ->> 'id')::uuid as id,
           ((e ->> 'current_amount')::numeric)::bigint as amount,
           (e ->> 'date')::date as d
    from jsonb_array_elements(p_updates) as e
  ),
  upd as (
    update public.investments i
    set current_amount = u.amount, yield_updated_at = u.d
    from u
    where i.id = u.id
      and u.amount >= 0
      and i.yield_index is not null
      and (i.yield_updated_at is null or i.yield_updated_at < u.d)
      and exists (select 1 from public.notification_settings s where s.user_id = i.user_id and s.yield_enabled)
    returning 1
  )
  select count(*) into v_count from upd;
  return v_count;
end;
$$;

-- ============================================================================ permissões
revoke execute on function public.n8n_notification_targets() from public, anon, authenticated;
revoke execute on function public.n8n_due_digest(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public.n8n_claim_notification(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.n8n_release_notification(uuid) from public, anon, authenticated;
revoke execute on function public.n8n_category_totals(uuid, date, date, text) from public, anon, authenticated;
revoke execute on function public.n8n_claim_import_jobs(integer) from public, anon, authenticated;
revoke execute on function public.n8n_save_import_rows(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.n8n_fail_import_job(uuid, text) from public, anon, authenticated;
revoke execute on function public.n8n_yield_investments() from public, anon, authenticated;
revoke execute on function public.n8n_apply_yields(jsonb) from public, anon, authenticated;

grant execute on function public.n8n_notification_targets() to service_role;
grant execute on function public.n8n_due_digest(uuid, date, integer) to service_role;
grant execute on function public.n8n_claim_notification(uuid, text, text, text, text, jsonb) to service_role;
grant execute on function public.n8n_release_notification(uuid) to service_role;
grant execute on function public.n8n_category_totals(uuid, date, date, text) to service_role;
grant execute on function public.n8n_claim_import_jobs(integer) to service_role;
grant execute on function public.n8n_save_import_rows(uuid, jsonb) to service_role;
grant execute on function public.n8n_fail_import_job(uuid, text) to service_role;
grant execute on function public.n8n_yield_investments() to service_role;
grant execute on function public.n8n_apply_yields(jsonb) to service_role;
