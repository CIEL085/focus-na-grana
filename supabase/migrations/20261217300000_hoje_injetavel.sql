-- "Hoje" injetável nas RPCs que decidem algo pelo dia (fatura fechada?, data futura?, próximo vencimento).
--
-- Cada função abaixo ganhou o último parâmetro `p_today date default null`: o app passa o "hoje" dele (calculado no
-- fuso das Configurações, o mesmo das telas) e, sem ele, vale a data do servidor no fuso da pessoa
-- (`private.user_today()`), como antes. Isso deixa o relógio testável (a suíte de contrato fixa 2026-12-10) e o app
-- coerente com o que a pessoa vê. Não é fronteira de segurança: a pessoa já escolhe as próprias datas; a RLS
-- continua sendo quem protege os dados.
--
-- Mudou só o que foi dito acima: o corpo de cada função é o da migration original, com
-- `private.user_today()` trocado por `coalesce(p_today, private.user_today())`. Quem chamava sem o parâmetro novo
-- continua funcionando (ele tem padrão).

drop function private.next_due_date(int);
drop function private.insert_next_installment(public.debts);
drop function public.update_card(uuid, jsonb);
drop function public.pay_invoice(uuid, text, uuid, date, bigint);
drop function public.transfer_between_accounts(uuid, uuid, bigint, date, text);
drop function public.create_debt(jsonb);
drop function public.update_debt(uuid, jsonb);
drop function public.pay_debt_installment(uuid, uuid);
drop function public.add_goal_contribution(uuid, bigint, date, text);
drop function public.duplicate_goal(uuid);

create function private.next_due_date(p_due_day int, p_today date default null) returns date
language sql
stable
set search_path = ''
as $$
  select case
    when private.date_in_month(private.month_of(coalesce(p_today, private.user_today())), p_due_day) >= coalesce(p_today, private.user_today())
      then private.date_in_month(private.month_of(coalesce(p_today, private.user_today())), p_due_day)
    else private.date_in_month(private.add_months_ym(private.month_of(coalesce(p_today, private.user_today())), 1), p_due_day)
  end
$$;

create function private.insert_next_installment(p_debt public.debts, p_today date default null) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_last date;
  v_last_n int;
begin
  select max(t.date), max(t.installment_n) into v_last, v_last_n from public.transactions t where t.debt_id = p_debt.id;
  perform private.insert_debt_installment(
    p_debt,
    case
      when v_last is null then private.month_of(private.next_due_date(p_debt.due_day, p_today))
      else private.add_months_ym(private.month_of(v_last), 1)
    end,
    case when p_debt.type = 'recurring' then null else greatest(p_debt.installments_paid, coalesce(v_last_n, 0)) + 1 end
  );
end;
$$;

create function public.update_card(p_id uuid, p_patch jsonb, p_today date default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  cur public.cards;
  v_closing int;
  v_due int;
  v_open text;
  v_from text;
  v_last4 text;
  v_limit bigint;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform private.fail_validation('patch', 'Envie os campos a alterar.');
  end if;
  select * into cur from public.cards where id = p_id for update;
  if not found then
    perform private.fail_not_found('Cartão');
  end if;

  v_last4 := coalesce(p_patch ->> 'last4', cur.last4);
  if v_last4 !~ '^[0-9]{4}$' then
    perform private.fail_validation('last4', 'Informe apenas os 4 últimos dígitos.');
  end if;
  v_limit := case when p_patch ->> 'credit_limit' is not null then private.json_cents(p_patch, 'credit_limit', 'limit') else cur.credit_limit end;
  if v_limit <= 0 then
    perform private.fail_validation('limit', 'O valor deve ser maior que zero.');
  end if;
  v_closing := coalesce((p_patch ->> 'closing_day')::int, cur.closing_day);
  v_due := coalesce((p_patch ->> 'due_day')::int, cur.due_day);
  if v_closing not between 1 and 31 then
    perform private.fail_validation('closingDay', 'Dia entre 1 e 31.');
  end if;
  if v_due not between 1 and 31 then
    perform private.fail_validation('dueDay', 'Dia entre 1 e 31.');
  end if;

  if v_closing <> cur.closing_day or v_due <> cur.due_day then
    -- Fatura aberta hoje pela regra vigente; a nova regra vale dela em diante se o novo fechamento ainda não passou.
    v_open := private.invoice_month_for_card(p_id, coalesce(p_today, private.user_today()));
    v_from := case
      when coalesce(p_today, private.user_today()) < private.date_in_month(v_open, v_closing) then v_open
      else private.add_months_ym(v_open, 1)
    end;
    if not exists (select 1 from public.card_rules r where r.card_id = p_id) then
      insert into public.card_rules (card_id, from_invoice_month, closing_day, due_day)
      values (p_id, '0001-01', cur.closing_day, cur.due_day);
    end if;
    delete from public.card_rules where card_id = p_id and from_invoice_month >= v_from;
    insert into public.card_rules (card_id, from_invoice_month, closing_day, due_day)
    values (p_id, v_from, v_closing, v_due);
  end if;

  update public.cards
     set nickname = coalesce(btrim(p_patch ->> 'nickname'), nickname),
         bank = coalesce(btrim(p_patch ->> 'bank'), bank),
         brand = coalesce(p_patch ->> 'brand', brand),
         last4 = v_last4,
         credit_limit = v_limit,
         closing_day = v_closing,
         due_day = v_due,
         texture = coalesce(p_patch ->> 'texture', texture)
   where id = p_id;

  if v_from is not null then
    -- A regra nova vale também para compras já feitas nessa fatura aberta; faturas pagas e anteriores não mudam.
    update public.transactions t
       set invoice_month = private.invoice_month_for_card(t.card_id, t.date, coalesce(t.installment_n, 1) - 1)
     where t.card_id = p_id
       and t.payment_method = 'credit'
       and t.invoice_month >= v_from
       and not private.is_invoice_paid(t.card_id, t.invoice_month);
  end if;
  return private.card_json(p_id);
end;
$$;

create function public.pay_invoice(
  p_card_id uuid,
  p_invoice_month text,
  p_account_id uuid,
  p_date date default null,
  p_expected_amount bigint default null,
  p_today date default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_card public.cards;
  v_archived boolean;
  v_total bigint;
  v_closing date;
  v_paid_on date;
  v_payment public.invoice_payments;
begin
  if p_invoice_month is null or p_invoice_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    perform private.fail_validation('invoiceMonth', 'Mês inválido (use AAAA-MM).');
  end if;
  if p_expected_amount is not null and p_expected_amount < 0 then
    perform private.fail_validation('expectedAmount', 'O valor não pode ser negativo.');
  end if;
  select * into v_card from public.cards where id = p_card_id for update;
  if not found then
    perform private.fail_not_found('Cartão');
  end if;
  select a.archived into v_archived from public.accounts a where a.id = p_account_id;
  if not found then
    perform private.fail_not_found('Conta');
  end if;
  if v_archived then
    perform private.fail_conflict('Escolha uma conta que não esteja arquivada.');
  end if;

  if private.is_invoice_paid(p_card_id, p_invoice_month) then
    perform private.fail_conflict('Esta fatura já foi paga.');
  end if;
  v_closing := private.invoice_closing_date(p_card_id, p_invoice_month);
  if coalesce(p_today, private.user_today()) < v_closing then
    perform private.fail_conflict('A fatura ainda não fechou: só dá para pagar depois do fechamento.');
  end if;
  v_total := private.invoice_total(p_card_id, p_invoice_month);
  if v_total <= 0 then
    perform private.fail_conflict('Esta fatura não tem lançamentos.');
  end if;
  if p_expected_amount is not null and p_expected_amount <> v_total then
    perform private.fail_validation(
      'expectedAmount',
      format(
        'O total desta fatura mudou para %s. Confira o novo valor e confirme de novo.',
        private.format_brl(v_total)
      )
    );
  end if;
  -- O dinheiro só sai depois do fechamento e não pode ser datado no futuro.
  v_paid_on := coalesce(p_date, coalesce(p_today, private.user_today()));
  if v_paid_on > coalesce(p_today, private.user_today()) then
    perform private.fail_validation('date', 'A data do pagamento não pode ser futura.');
  end if;
  if v_paid_on < v_closing then
    perform private.fail_validation('date', 'A data do pagamento não pode ser antes do fechamento.');
  end if;

  -- Primeiro as compras viram pagas (o trigger da fatura paga só barra depois do pagamento registrado).
  update public.transactions
     set status = 'paid'
   where card_id = p_card_id and payment_method = 'credit' and invoice_month = p_invoice_month;
  begin
    insert into public.invoice_payments (card_id, account_id, invoice_month, amount, date)
    values (p_card_id, p_account_id, p_invoice_month, v_total, v_paid_on)
    returning * into v_payment;
  exception when unique_violation then
    perform private.fail_conflict('Esta fatura já foi paga.');
  end;
  return to_jsonb(v_payment);
end;
$$;

create function public.transfer_between_accounts(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount bigint,
  p_date date default null,
  p_note text default null,
  p_today date default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_from public.accounts;
  v_to public.accounts;
  v_date date := coalesce(p_date, coalesce(p_today, private.user_today()));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.transfers;
begin
  if p_amount is null or p_amount <= 0 then
    perform private.fail_validation('amount', 'O valor deve ser maior que zero.');
  end if;
  if p_from_account_id = p_to_account_id then
    perform private.fail_validation('toAccountId', 'Escolha contas diferentes.');
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    perform private.fail_validation('note', 'Máximo de 200 caracteres.');
  end if;
  select * into v_from from public.accounts where id = p_from_account_id;
  if not found then
    perform private.fail_not_found('Conta de origem');
  end if;
  select * into v_to from public.accounts where id = p_to_account_id;
  if not found then
    perform private.fail_not_found('Conta de destino');
  end if;
  if v_from.archived or v_to.archived then
    perform private.fail_conflict('Não é possível transferir de ou para uma conta arquivada.');
  end if;
  if v_date > coalesce(p_today, private.user_today()) then
    perform private.fail_validation('date', 'A transferência não pode ter data futura.');
  end if;
  insert into public.transfers (from_account_id, to_account_id, amount, date, note)
  values (p_from_account_id, p_to_account_id, p_amount, v_date, v_note)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

create function public.create_debt(p_debt jsonb, p_today date default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_debt ->> 'name', ''));
  v_type text := p_debt ->> 'type';
  v_installment bigint := private.json_cents(p_debt, 'installment_amount', 'installmentAmount');
  v_total int := coalesce((p_debt ->> 'installments_total')::int, 0);
  v_paid int := coalesce((p_debt ->> 'installments_paid')::int, 0);
  v_due int := (p_debt ->> 'due_day')::int;
  v_category uuid := private.json_uuid(p_debt, 'category_id', 'categoryId');
  v_amount bigint;
  v_rate numeric := (p_debt ->> 'interest_rate')::numeric;
  v_row public.debts;
  v_first text;
  i int;
begin
  if v_type is null then
    perform private.fail_validation('type', 'Tipo de dívida inválido.');
  end if;
  if v_due is null then
    perform private.fail_validation('dueDay', 'Dia entre 1 e 31.');
  end if;
  if v_paid < 0 then
    perform private.fail_validation('installmentsPaid', 'Parcelas pagas não podem ser negativas.');
  end if;
  if v_rate is not null and v_rate not between 0 and 100 then
    perform private.fail_validation('interestRate', 'Juros entre 0 e 100%.');
  end if;
  perform private.assert_debt_rules(v_name, v_type, v_installment, v_total, v_paid, v_due);
  if v_category is null then
    perform private.fail_validation('categoryId', 'Identificador obrigatório.');
  end if;
  perform private.assert_debt_category(v_category);
  v_amount := case when p_debt ->> 'total_amount' is not null
    then private.json_cents(p_debt, 'total_amount', 'totalAmount') else v_total * v_installment end;
  if v_amount < 0 then
    perform private.fail_validation('totalAmount', 'O valor não pode ser negativo.');
  end if;

  insert into public.debts (
    name, type, total_amount, installment_amount, installments_total, installments_paid, interest_rate, due_day, category_id
  ) values (v_name, v_type, v_amount, v_installment, v_total, v_paid, v_rate, v_due, v_category)
  returning * into v_row;

  v_first := private.month_of(private.next_due_date(v_due, p_today));
  if v_type = 'recurring' then
    for i in 0 .. 11 loop
      perform private.insert_debt_installment(v_row, private.add_months_ym(v_first, i), null);
    end loop;
  else
    for i in 0 .. greatest(0, v_total - v_paid) - 1 loop
      perform private.insert_debt_installment(v_row, private.add_months_ym(v_first, i), v_paid + i + 1);
    end loop;
  end if;
  return to_jsonb(v_row);
end;
$$;

create function public.update_debt(p_id uuid, p_patch jsonb, p_today date default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  cur public.debts;
  nxt public.debts;
  v_name text;
  v_type text;
  v_installment bigint;
  v_total int;
  v_paid int;
  v_due int;
  v_category uuid;
  v_amount bigint;
  v_remaining int;
  v_pending int;
  i int;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform private.fail_validation('patch', 'Envie os campos a alterar.');
  end if;
  select * into cur from public.debts where id = p_id for update;
  if not found then
    perform private.fail_not_found('Dívida');
  end if;

  v_name := btrim(coalesce(p_patch ->> 'name', cur.name));
  v_type := coalesce(p_patch ->> 'type', cur.type);
  v_installment := case when p_patch ->> 'installment_amount' is not null
    then private.json_cents(p_patch, 'installment_amount', 'installmentAmount') else cur.installment_amount end;
  v_total := coalesce((p_patch ->> 'installments_total')::int, cur.installments_total);
  v_paid := coalesce((p_patch ->> 'installments_paid')::int, cur.installments_paid);
  v_due := coalesce((p_patch ->> 'due_day')::int, cur.due_day);
  v_category := coalesce(private.json_uuid(p_patch, 'category_id', 'categoryId'), cur.category_id);
  v_amount := case
    when p_patch ->> 'total_amount' is not null then private.json_cents(p_patch, 'total_amount', 'totalAmount')
    when p_patch ->> 'installment_amount' is not null or p_patch ->> 'installments_total' is not null
      then v_total * v_installment
    else cur.total_amount
  end;

  if v_paid < 0 then
    perform private.fail_validation('installmentsPaid', 'Parcelas pagas não podem ser negativas.');
  end if;
  perform private.assert_debt_rules(v_name, v_type, v_installment, v_total, v_paid, v_due);
  perform private.assert_debt_category(v_category);
  if exists (select 1 from public.goals g where g.linked_debt_id = p_id and g.status <> 'archived')
     and (v_type = 'recurring' or v_total < 1) then
    perform private.fail_conflict(
      'Há uma meta vinculada: a dívida precisa continuar com um total de parcelas definido.'
    );
  end if;

  update public.debts
     set name = v_name, type = v_type, total_amount = v_amount, installment_amount = v_installment,
         installments_total = v_total, installments_paid = v_paid, due_day = v_due, category_id = v_category,
         interest_rate = case when p_patch ? 'interest_rate' then (p_patch ->> 'interest_rate')::numeric else interest_rate end
   where id = p_id
  returning * into nxt;

  -- Parcelas pendentes acompanham valor, categoria, nome e dia de vencimento.
  update public.transactions t
     set amount = nxt.installment_amount, category_id = nxt.category_id, description = nxt.name,
         date = private.date_in_month(private.month_of(t.date), nxt.due_day)
   where t.debt_id = p_id and t.status <> 'paid';

  if v_type = 'recurring' then
    update public.transactions
       set installment_n = null, installment_total = null, recurrence_frequency = 'monthly'
     where debt_id = p_id and status <> 'paid';
  else
    v_remaining := greatest(0, v_total - v_paid);
    -- Fica(m) as `v_remaining` pendentes mais antigas, renumeradas em sequência; as que sobram saem.
    with pend as (
      select t.id, row_number() over (order by t.date, t.id) as rn
      from public.transactions t where t.debt_id = p_id and t.status <> 'paid'
    )
    update public.transactions t
       set installment_n = v_paid + pend.rn, installment_total = v_total,
           recurrence_frequency = null, recurrence_end_date = null
      from pend
     where t.id = pend.id and pend.rn <= v_remaining;
    with pend as (
      select t.id, row_number() over (order by t.date, t.id) as rn
      from public.transactions t where t.debt_id = p_id and t.status <> 'paid'
    )
    delete from public.transactions t using pend where t.id = pend.id and pend.rn > v_remaining;
    select count(*) into v_pending from public.transactions t where t.debt_id = p_id and t.status <> 'paid';
    for i in v_pending + 1 .. v_remaining loop
      perform private.insert_next_installment(nxt, p_today);
    end loop;
  end if;
  return to_jsonb(nxt);
end;
$$;

create function public.pay_debt_installment(p_debt_id uuid, p_account_id uuid, p_today date default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_debt public.debts;
  v_tx uuid;
begin
  select * into v_debt from public.debts where id = p_debt_id for update;
  if not found then
    perform private.fail_not_found('Dívida');
  end if;
  if v_debt.type <> 'recurring' and v_debt.installments_paid >= v_debt.installments_total then
    perform private.fail_conflict('Esta dívida já está quitada.');
  end if;
  select t.id into v_tx
  from public.transactions t
  where t.debt_id = p_debt_id and t.status <> 'paid'
  order by t.date, t.id
  limit 1;
  if v_tx is null then
    -- Sem parcela pendente: lança a seguinte, depois da última já lançada.
    perform private.insert_next_installment(v_debt, p_today);
    select t.id into v_tx
    from public.transactions t
    where t.debt_id = p_debt_id and t.status <> 'paid'
    order by t.date desc, t.id
    limit 1;
  end if;
  perform private.mark_paid(v_tx, p_account_id);
  return jsonb_build_object(
    'debt', (select to_jsonb(d) from public.debts d where d.id = p_debt_id),
    'transaction', private.transaction_json(v_tx)
  );
end;
$$;

create function public.add_goal_contribution(
  p_goal_id uuid,
  p_amount bigint,
  p_date date default null,
  p_note text default null,
  p_today date default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
  v_date date := coalesce(p_date, coalesce(p_today, private.user_today()));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before bigint;
  v_after bigint;
  v_target bigint;
  v_completed boolean;
  v_row public.goal_contributions;
begin
  if p_amount is null or p_amount <= 0 then
    perform private.fail_validation('amount', 'O valor deve ser maior que zero.');
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    perform private.fail_validation('note', 'Máximo de 200 caracteres.');
  end if;
  select * into v_goal from public.goals where id = p_goal_id for update;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  if v_goal.funding_mode not in ('manual', 'monthly') then
    perform private.fail_conflict(
      'Esta meta é alimentada pelos investimentos ou pela dívida vinculada, não por aportes.'
    );
  end if;
  if private.goal_effective_status(v_goal) <> 'active' then
    perform private.fail_conflict('Só metas ativas recebem aportes.');
  end if;
  if v_date > coalesce(p_today, private.user_today()) then
    perform private.fail_validation('date', 'A data do aporte não pode ser futura: registre quando ele acontecer.');
  end if;

  v_before := private.goal_current(v_goal);
  v_target := private.goal_target(v_goal);
  insert into public.goal_contributions (goal_id, amount, date, note)
  values (p_goal_id, p_amount, v_date, v_note)
  returning * into v_row;
  v_after := private.goal_current(v_goal);
  v_completed := v_before < v_target and v_after >= v_target;
  if v_completed then
    update public.goals set status = 'done' where id = p_goal_id;
  end if;
  return jsonb_build_object(
    'contribution', to_jsonb(v_row),
    'goal', private.goal_json(p_goal_id),
    'before_current', v_before,
    'after_current', v_after,
    'target', v_target,
    'completed', v_completed
  );
end;
$$;

create function public.duplicate_goal(p_id uuid, p_today date default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
  v_today date := coalesce(p_today, private.user_today());
  v_linked boolean;
  v_new uuid;
begin
  select * into v_goal from public.goals where id = p_id;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  v_linked := v_goal.funding_mode in ('linkedInvestments', 'linkedDebt');
  insert into public.goals (
    name, target_amount, initial_amount, deadline, start_date, kind, icon, color, cover, description, funding_mode,
    monthly_contribution, linked_debt_id, milestones, priority, status
  ) values (
    -- O nome tem no máximo 60 caracteres: corta o original para o sufixo caber.
    rtrim(left(v_goal.name, 52)) || ' (cópia)',
    case when v_linked then private.goal_target(v_goal) else v_goal.target_amount end,
    0,
    case
      when v_goal.deadline >= v_today then v_goal.deadline
      else private.date_in_month(
        private.add_months_ym(private.month_of(v_today), 12), extract(day from v_goal.deadline)::int
      )
    end,
    v_today, v_goal.kind, v_goal.icon, v_goal.color, v_goal.cover, v_goal.description,
    case when v_linked then 'manual' else v_goal.funding_mode end,
    case when v_goal.funding_mode = 'monthly' then v_goal.monthly_contribution end,
    null, v_goal.milestones, null, 'active'
  ) returning id into v_new;
  return private.goal_json(v_new);
end;
$$;

-- Permissões: as funções novas valem como as antigas (só quem está logado chama; visitante não).
do $$
declare
  s text;
begin
  foreach s in array array[
    'private.next_due_date(int, date)',
    'private.insert_next_installment(public.debts, date)',
    'public.update_card(uuid, jsonb, date)',
    'public.pay_invoice(uuid, text, uuid, date, bigint, date)',
    'public.transfer_between_accounts(uuid, uuid, bigint, date, text, date)',
    'public.create_debt(jsonb, date)',
    'public.update_debt(uuid, jsonb, date)',
    'public.pay_debt_installment(uuid, uuid, date)',
    'public.add_goal_contribution(uuid, bigint, date, text, date)',
    'public.duplicate_goal(uuid, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', s);
    execute format('grant execute on function %s to authenticated, service_role', s);
  end loop;
end;
$$;
