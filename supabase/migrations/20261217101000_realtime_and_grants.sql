-- Realtime: as tabelas da pessoa entram na publicação `supabase_realtime` (o front invalida o cache quando algo muda).
-- `replica identity` padrão serve: o evento de delete traz só a chave primária, que basta para invalidar.
-- O Realtime respeita a RLS: cada pessoa só recebe os eventos das próprias linhas.

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array[
      'profiles', 'accounts', 'cards', 'card_rules', 'categories', 'tags', 'debts', 'transactions',
      'transaction_tags', 'investments', 'goals', 'goal_investments', 'goal_contributions', 'transfers',
      'balance_adjustments', 'invoice_payments'
    ] loop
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

-- ---------------------------------------------------------------- permissão de execução das funções
-- Postgres dá `execute` a todo mundo (public) por padrão, e o Supabase ainda dá a `anon`. Aqui tira de `public` e
-- de `anon` em TODAS as funções destas migrations (visitante sem login não chama nada) e concede só a
-- `authenticated` (e `service_role`). Funções de trigger não precisam de grant. As duas do cadastro seguem fechadas.

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.prorettype = 'pg_catalog.trigger'::pg_catalog.regtype as is_trigger, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f'
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    if not r.is_trigger and r.proname <> 'seed_user_defaults' then
      execute format('grant execute on function %s to authenticated, service_role', r.sig);
    end if;
  end loop;
end;
$$;
