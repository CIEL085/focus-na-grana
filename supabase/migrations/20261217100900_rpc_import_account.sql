-- Importar os dados do navegador (AppData da Fase 1) e excluir a conta.

-- Id novo e estável para cada id do JSON importado. O seed do mock usa ids fixos (iguais para todo mundo), e `id` é
-- chave primária global: reaproveitá-los faria a segunda pessoa a importar bater na primeira. O id novo mistura o id
-- da pessoa com o antigo, então a importação nunca colide entre contas e as referências continuam batendo.
create function private.import_id(p_user uuid, p_old text) returns uuid
language sql
immutable
set search_path = ''
as $$ select md5(p_user::text || ':' || p_old)::uuid $$;

-- Grava um AppData inteiro da Fase 1 (formato de src/types/entities.ts, camelCase) numa transação. Só numa conta vazia:
-- sem contas, cartões, lançamentos, dívidas, investimentos nem metas. As categorias e tags do JSON SUBSTITUEM as
-- padrão do cadastro (que ainda ninguém usou). `tips` do JSON é ignorado (as dicas são globais) e `theme` do
-- cartão também. Devolve a contagem do que foi gravado.
create function public.import_app_data(p_payload jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_settings jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
begin
  if v_uid is null then
    raise exception 'Não autenticado.' using errcode = '28000';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    perform private.fail_validation('payload', 'Arquivo de dados inválido.');
  end if;
  if exists (select 1 from public.accounts)
     or exists (select 1 from public.cards)
     or exists (select 1 from public.transactions)
     or exists (select 1 from public.debts)
     or exists (select 1 from public.investments)
     or exists (select 1 from public.goals)
     or exists (select 1 from public.transfers) then
    raise exception 'Sua conta já tem dados. A importação só funciona numa conta vazia.' using errcode = 'P0C01';
  end if;

  -- O contador de parcelas pagas das dívidas já vem pronto no JSON: o trigger fica quieto só nesta transação.
  perform set_config('private.skip_debt_counter', '1', true);

  v_settings := coalesce(p_payload -> 'settings', '{}'::jsonb);
  update public.profiles
     set theme = coalesce(v_settings ->> 'theme', theme),
         month_start_day = coalesce((v_settings ->> 'monthStartDay')::int, month_start_day),
         reduced_motion = coalesce((v_settings ->> 'reducedMotion')::boolean, reduced_motion),
         mascot_enabled = coalesce((v_settings ->> 'mascotEnabled')::boolean, mascot_enabled),
         tips_frequency = coalesce(v_settings ->> 'tipsFrequency', tips_frequency),
         display_name = left(coalesce(v_settings ->> 'displayName', display_name), 40),
         timezone = coalesce(v_settings ->> 'timezone', timezone)
   where id = v_uid;

  delete from public.tags where user_id = v_uid;
  delete from public.categories where user_id = v_uid;

  insert into public.categories (id, user_id, name, color, icon, kind, description, position, archived)
  select private.import_id(v_uid, x.id), v_uid, x.name, x.color, x.icon, x.kind, coalesce(x.description, ''),
         x."order", coalesce(x.archived, false)
  from jsonb_to_recordset(coalesce(p_payload -> 'categories', '[]')) as x (
    id text, name text, color text, icon text, kind text, description text, "order" int, archived boolean
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('categories', v_n);

  insert into public.tags (id, user_id, name, color, category_id)
  select private.import_id(v_uid, x.id), v_uid, x.name, x.color, private.import_id(v_uid, x."categoryId")
  from jsonb_to_recordset(coalesce(p_payload -> 'tags', '[]')) as x (id text, name text, color text, "categoryId" text);
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('tags', v_n);

  insert into public.accounts (id, user_id, name, type, institution, initial_balance, color, icon, include_in_wallet, archived)
  select private.import_id(v_uid, x.id), v_uid, x.name, x.type, coalesce(x.institution, ''), coalesce(x."initialBalance", 0),
         x.color, x.icon, coalesce(x."includeInWallet", true), coalesce(x.archived, false)
  from jsonb_to_recordset(coalesce(p_payload -> 'accounts', '[]')) as x (
    id text, name text, type text, institution text, "initialBalance" bigint, color text, icon text,
    "includeInWallet" boolean, archived boolean
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('accounts', v_n);

  insert into public.cards (id, user_id, nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture)
  select private.import_id(v_uid, x.id), v_uid, x.nickname, x.bank, x.brand, x.last4, x."limit", x."closingDay", x."dueDay", x.texture
  from jsonb_to_recordset(coalesce(p_payload -> 'cards', '[]')) as x (
    id text, nickname text, bank text, brand text, last4 text, "limit" bigint, "closingDay" int, "dueDay" int, texture text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('cards', v_n);

  insert into public.card_rules (user_id, card_id, from_invoice_month, closing_day, due_day)
  select v_uid, private.import_id(v_uid, c.id), r."fromInvoiceMonth", r."closingDay", r."dueDay"
  from jsonb_to_recordset(coalesce(p_payload -> 'cards', '[]')) as c (id text, rules jsonb),
       jsonb_to_recordset(coalesce(c.rules, '[]')) as r ("fromInvoiceMonth" text, "closingDay" int, "dueDay" int);

  insert into public.debts (
    id, user_id, name, type, total_amount, installment_amount, installments_total, installments_paid,
    interest_rate, due_day, category_id
  )
  select private.import_id(v_uid, x.id), v_uid, x.name, x.type, x."totalAmount", x."installmentAmount", x."installmentsTotal",
         coalesce(x."installmentsPaid", 0), x."interestRate", x."dueDay", private.import_id(v_uid, x."categoryId")
  from jsonb_to_recordset(coalesce(p_payload -> 'debts', '[]')) as x (
    id text, name text, type text, "totalAmount" bigint, "installmentAmount" bigint, "installmentsTotal" int,
    "installmentsPaid" int, "interestRate" numeric, "dueDay" int, "categoryId" text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('debts', v_n);

  insert into public.investments (
    id, user_id, name, type, institution, invested_amount, current_amount, date, maturity, liquidity, goal
  )
  select private.import_id(v_uid, x.id), v_uid, x.name, x.type, x.institution, x."investedAmount", x."currentAmount",
         x.date, x.maturity, x.liquidity, x.goal
  from jsonb_to_recordset(coalesce(p_payload -> 'investments', '[]')) as x (
    id text, name text, type text, institution text, "investedAmount" bigint, "currentAmount" bigint, date date,
    maturity date, liquidity text, goal text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('investments', v_n);

  -- Prioridade única entre as não arquivadas: renumera de 1 a n pela ordem (prioridade, nome).
  insert into public.goals (
    id, user_id, name, target_amount, initial_amount, deadline, start_date, kind, icon, color, cover, description,
    funding_mode, monthly_contribution, linked_debt_id, milestones, priority, status
  )
  select private.import_id(v_uid, x.id), v_uid, x.name, x."targetAmount", coalesce(x."initialAmount", 0), x.deadline,
         x."createdAt", x.kind, x.icon, x.color, x.cover, coalesce(x.description, ''), x."fundingMode",
         x."monthlyContribution", private.import_id(v_uid, x."linkedDebtId"),
         case
           when x.milestones is null or jsonb_array_length(x.milestones) = 0 then '{25,50,75,100}'::int[]
           else array(select m::int from jsonb_array_elements_text(x.milestones) m)
         end,
         (row_number() over (order by x.priority, x.name, x.id))::int,
         x.status
  from jsonb_to_recordset(coalesce(p_payload -> 'goals', '[]')) as x (
    id text, name text, "targetAmount" bigint, "initialAmount" bigint, deadline date, "createdAt" date, kind text,
    icon text, color text, cover text, description text, "fundingMode" text, "monthlyContribution" bigint,
    "linkedDebtId" text, milestones jsonb, priority int, status text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('goals', v_n);

  insert into public.goal_investments (user_id, goal_id, investment_id)
  select v_uid, private.import_id(v_uid, g.id), private.import_id(v_uid, inv)
  from jsonb_to_recordset(coalesce(p_payload -> 'goals', '[]')) as g (id text, "linkedInvestmentIds" jsonb),
       jsonb_array_elements_text(coalesce(g."linkedInvestmentIds", '[]')) as inv
  on conflict do nothing;

  insert into public.transactions (
    id, user_id, kind, amount, date, description, category_id, payment_method, account_id, card_id,
    installment_n, installment_total, recurrence_frequency, recurrence_end_date, status, purchase_id, debt_id,
    invoice_month
  )
  select private.import_id(v_uid, x.id), v_uid, x.kind, x.amount, x.date, x.description,
         private.import_id(v_uid, x."categoryId"), x."paymentMethod", private.import_id(v_uid, x."accountId"),
         private.import_id(v_uid, x."cardId"),
         (x.installment ->> 'n')::int, (x.installment ->> 'total')::int,
         x.recurrence ->> 'frequency', (x.recurrence ->> 'endDate')::date,
         case when x.status = 'paid' then 'paid' else 'pending' end,
         private.import_id(v_uid, x."purchaseId"), private.import_id(v_uid, x."debtId"),
         case when x."paymentMethod" = 'credit' then
           coalesce(
             x."invoiceMonth",
             private.invoice_month_for_card(
               private.import_id(v_uid, x."cardId"), x.date, coalesce((x.installment ->> 'n')::int, 1) - 1
             )
           )
         end
  from jsonb_to_recordset(coalesce(p_payload -> 'transactions', '[]')) as x (
    id text, kind text, amount bigint, date date, description text, "categoryId" text, "paymentMethod" text,
    "accountId" text, "cardId" text, installment jsonb, recurrence jsonb, status text, "purchaseId" text,
    "debtId" text, "invoiceMonth" text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('transactions', v_n);

  insert into public.transaction_tags (user_id, transaction_id, tag_id)
  select v_uid, private.import_id(v_uid, x.id), private.import_id(v_uid, tag)
  from jsonb_to_recordset(coalesce(p_payload -> 'transactions', '[]')) as x (id text, "tagIds" jsonb),
       jsonb_array_elements_text(coalesce(x."tagIds", '[]')) as tag
  on conflict do nothing;

  insert into public.goal_contributions (id, user_id, goal_id, amount, date, note)
  select private.import_id(v_uid, x.id), v_uid, private.import_id(v_uid, x."goalId"), x.amount, x.date, nullif(x.note, '')
  from jsonb_to_recordset(coalesce(p_payload -> 'goalContributions', '[]')) as x (
    id text, "goalId" text, amount bigint, date date, note text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('goalContributions', v_n);

  insert into public.transfers (id, user_id, from_account_id, to_account_id, amount, date, note)
  select private.import_id(v_uid, x.id), v_uid, private.import_id(v_uid, x."fromAccountId"),
         private.import_id(v_uid, x."toAccountId"), x.amount, x.date, nullif(x.note, '')
  from jsonb_to_recordset(coalesce(p_payload -> 'transfers', '[]')) as x (
    id text, "fromAccountId" text, "toAccountId" text, amount bigint, date date, note text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('transfers', v_n);

  insert into public.balance_adjustments (id, user_id, account_id, amount, date, note)
  select private.import_id(v_uid, x.id), v_uid, private.import_id(v_uid, x."accountId"), x.amount, x.date, nullif(x.note, '')
  from jsonb_to_recordset(coalesce(p_payload -> 'balanceAdjustments', '[]')) as x (
    id text, "accountId" text, amount bigint, date date, note text
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('balanceAdjustments', v_n);

  insert into public.invoice_payments (id, user_id, card_id, account_id, invoice_month, amount, date)
  select private.import_id(v_uid, x.id), v_uid, private.import_id(v_uid, x."cardId"),
         private.import_id(v_uid, x."accountId"), x."invoiceMonth", x.amount, x.date
  from jsonb_to_recordset(coalesce(p_payload -> 'invoicePayments', '[]')) as x (
    id text, "cardId" text, "accountId" text, "invoiceMonth" text, amount bigint, date date
  );
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('invoicePayments', v_n);

  return v_counts;
end;
$$;

-- Exclui a conta de quem chama e TUDO dela (as tabelas têm `on delete cascade` para auth.users).
-- Única função `security definer` do contrato: precisa apagar em `auth.users`, que a pessoa não alcança.
-- Por isso a primeira coisa é conferir quem está chamando; só apaga a própria conta, nunca outra.
create function public.delete_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Não autenticado.' using errcode = '28000';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;
