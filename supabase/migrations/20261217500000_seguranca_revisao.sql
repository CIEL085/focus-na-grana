-- Correções da revisão de segurança da Fase 2 (orquestrador). Roda depois das migrations de todos os agentes.

-- --------------------------------------------------------------------------- 1. caminho do extrato
-- O N8N baixa o arquivo com a service_role. Um caminho com `..` ou `?` faria essa URL sair do bucket e ler qualquer
-- endpoint do Supabase. O caminho agora é só `<user_id>/<nome>.(csv|ofx|txt)`, sem barra extra, ponto-ponto ou query.
alter table public.import_jobs drop constraint import_jobs_path_in_own_folder;
alter table public.import_jobs add constraint import_jobs_path_in_own_folder check (
  storage_path ~* '^[0-9a-f-]{36}/[0-9a-z_-]{1,100}\.(csv|ofx|txt)$'
  and starts_with(storage_path, user_id::text || '/')
);

-- Só reserva job cujo arquivo existe de verdade no bucket `extratos` (dono = pasta da pessoa, pela política do Storage).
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
    where (s.status = 'pending'
       or (s.status = 'processing' and s.claimed_at < now() - interval '15 minutes'))
      and exists (
        select 1 from storage.objects o where o.bucket_id = 'extratos' and o.name = s.storage_path
      )
    order by s.created_at
    limit greatest(1, least(coalesce(p_limit, 5), 20))
    for update skip locked
  )
  returning j.id, j.user_id, j.kind, j.storage_path, j.original_name, j.account_id
$$;

-- --------------------------------------------------------------------------- 3. fila de importação
-- O job só nasce sem marca de reserva (claimed_at é do N8N).
drop policy import_jobs_insert on public.import_jobs;
create policy import_jobs_insert on public.import_jobs
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and status = 'pending' and error_message is null and rows_count = 0 and claimed_at is null
  );

-- Regras de quem está logado (o N8N roda como dono das funções `n8n_*` e não passa por aqui):
-- * no máximo 3 importações na fila por pessoa (a fila do N8N é compartilhada);
-- * só duas transições de status: tentar de novo (error -> pending) e confirmar (ready -> confirmed).
-- Fica num trigger e não na política: uma política de import_jobs que consulta import_jobs dá recursão (42P17).
create or replace function private.import_jobs_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.import_jobs q where q.user_id = new.user_id and q.status in ('pending', 'processing')) >= 3 then
      raise exception 'Você já tem 3 extratos na fila. Espere terminar para enviar outro.' using errcode = 'P0C01';
    end if;
  elsif new.status is distinct from old.status
     and not ((old.status = 'error' and new.status = 'pending') or (old.status = 'ready' and new.status = 'confirmed')) then
    raise exception 'Esta importação não pode passar de "%" para "%".', old.status, new.status using errcode = 'P0C01';
  end if;
  return new;
end
$$;

revoke execute on function private.import_jobs_guard() from public, anon, authenticated;

create trigger import_jobs_guard
  before insert or update on public.import_jobs
  for each row execute function private.import_jobs_guard();

-- --------------------------------------------------------------------------- 4. privilégios
-- Visitante não toca em tabela nenhuma (as tabelas criadas depois do `rls` herdavam o padrão do Supabase).
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on public.%I from anon', t.tablename);
  end loop;
end
$$;

-- Histórico de alertas, dicas da IA e linhas do extrato são escritos só pelo N8N.
revoke insert, update, delete on public.notifications from authenticated;
revoke insert on public.fox_messages, public.import_rows from authenticated;

-- Toda função de `public` nasce executável por PUBLIC: só quem está logado chama as RPCs; as `n8n_*` só a service_role.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname like 'n8n\_%' then
      execute format('revoke execute on function %s from authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end
$$;

-- --------------------------------------------------------------------------- 8. Realtime
-- Eventos DELETE do Realtime não passam pela RLS e levam a chave primária. Em `profiles` e `notification_settings` a
-- chave é o id da pessoa; o app não precisa de Realtime nelas (relê ao abrir).
alter publication supabase_realtime drop table public.profiles, public.notification_settings;
