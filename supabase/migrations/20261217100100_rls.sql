-- RLS em TODAS as tabelas, sem exceção (docs/PLANEJAMENTO-FASE-2.md §3.3).
--
-- Política padrão das tabelas da pessoa: só enxerga e mexe no que tem o próprio `user_id`.
-- `(select auth.uid())` (e não `auth.uid()` direto) deixa o Postgres avaliar a função uma vez por consulta
-- em vez de uma por linha.

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.cards enable row level security;
alter table public.card_rules enable row level security;
alter table public.categories enable row level security;
alter table public.tags enable row level security;
alter table public.debts enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_tags enable row level security;
alter table public.investments enable row level security;
alter table public.goals enable row level security;
alter table public.goal_investments enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.transfers enable row level security;
alter table public.balance_adjustments enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.tips enable row level security;

-- profiles: a chave é o próprio id. Sem política de delete (a conta some por `delete_account()`).
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Demais tabelas da pessoa: 4 políticas iguais (select, insert, update, delete).
do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts', 'cards', 'card_rules', 'categories', 'tags', 'debts', 'transactions', 'transaction_tags',
    'investments', 'goals', 'goal_investments', 'goal_contributions', 'transfers', 'balance_adjustments',
    'invoice_payments'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select_own', t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert_own', t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update_own', t
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete_own', t
    );
  end loop;
end;
$$;

-- tips: catálogo global, só leitura para quem está logado.
create policy tips_select_authenticated on public.tips for select to authenticated using (true);

-- ---------------------------------------------------------------- privilégios
-- Explícitos, para não depender dos privilégios padrão do projeto: `anon` não toca em nada; `authenticated` só
-- no que as políticas liberam.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on
  public.profiles, public.accounts, public.cards, public.card_rules, public.categories, public.tags,
  public.debts, public.transactions, public.transaction_tags, public.investments, public.goals,
  public.goal_investments, public.goal_contributions, public.transfers, public.balance_adjustments,
  public.invoice_payments
  to authenticated;

revoke all on public.tips from authenticated;
grant select on public.tips to authenticated;

grant all on all tables in schema public to service_role;
