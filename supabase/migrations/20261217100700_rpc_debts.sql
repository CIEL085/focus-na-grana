-- RPCs de dívidas: criar (gera as parcelas), atualizar (acerta as parcelas pendentes), remover e pagar parcela.
-- O contador `installments_paid` é mantido por trigger (ver 20261217100400_helpers_and_rules.sql).

-- Primeiro vencimento de `p_due_day` que ainda não passou.
create function private.next_due_date(p_due_day int) returns date
language sql
stable
set search_path = ''
as $$
  select case
    when private.date_in_month(private.month_of(private.user_today()), p_due_day) >= private.user_today()
      then private.date_in_month(private.month_of(private.user_today()), p_due_day)
    else private.date_in_month(private.add_months_ym(private.month_of(private.user_today()), 1), p_due_day)
  end
$$;

-- Lança a parcela `p_n` (ou uma ocorrência mensal, se p_n é null: dívida recorrente) no vencimento do mês `p_ym`.
create function private.insert_debt_installment(p_debt public.debts, p_ym text, p_n int) returns void
language sql
set search_path = ''
as $$
  insert into public.transactions (
    kind, amount, date, description, category_id, payment_method, status, debt_id,
    installment_n, installment_total, recurrence_frequency
  ) values (
    'fixed', p_debt.installment_amount, private.date_in_month(p_ym, p_debt.due_day), p_debt.name,
    p_debt.category_id, 'debit', 'pending', p_debt.id,
    p_n, case when p_n is not null then p_debt.installments_total end,
    case when p_n is null then 'monthly' end
  )
$$;

-- Próxima parcela DEPOIS da última já lançada (nunca repete um vencimento), numerada a partir do maior número.
create function private.insert_next_installment(p_debt public.debts) returns void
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
      when v_last is null then private.month_of(private.next_due_date(p_debt.due_day))
      else private.add_months_ym(private.month_of(v_last), 1)
    end,
    case when p_debt.type = 'recurring' then null else greatest(p_debt.installments_paid, coalesce(v_last_n, 0)) + 1 end
  );
end;
$$;

create function private.assert_debt_category(p_category uuid) returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_kind text;
begin
  select c.kind into v_kind from public.categories c where c.id = p_category;
  if not found then
    perform private.fail_validation('categoryId', 'Categoria não encontrada.');
  end if;
  if v_kind = 'income' then
    perform private.fail_validation('categoryId', 'Escolha uma categoria de despesa.');
  end if;
end;
$$;

-- Regras da dívida (debtInputSchema).
create function private.assert_debt_rules(p_name text, p_type text, p_installment bigint, p_total int, p_paid int, p_due int)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if char_length(p_name) = 0 then
    perform private.fail_validation('name', 'Informe o nome da dívida.');
  end if;
  if char_length(p_name) > 60 then
    perform private.fail_validation('name', 'Máximo de 60 caracteres.');
  end if;
  if p_type not in ('recurring', 'installment', 'loan') then
    perform private.fail_validation('type', 'Tipo de dívida inválido.');
  end if;
  if p_installment <= 0 then
    perform private.fail_validation('installmentAmount', 'O valor deve ser maior que zero.');
  end if;
  if p_total < 0 or p_total > 480 then
    perform private.fail_validation('installmentsTotal', 'Informe um total de parcelas entre 0 e 480.');
  end if;
  if p_due not between 1 and 31 then
    perform private.fail_validation('dueDay', 'Dia entre 1 e 31.');
  end if;
  if p_type <> 'recurring' and p_total < 1 then
    perform private.fail_validation('installmentsTotal', 'Informe o total de parcelas.');
  end if;
  if p_type <> 'recurring' and p_paid > p_total then
    perform private.fail_validation('installmentsPaid', 'Parcelas pagas não podem passar do total.');
  end if;
end;
$$;

-- p_debt (snake_case): name, type, total_amount (opcional: parcelas x valor), installment_amount, installments_total,
-- installments_paid (padrão 0), interest_rate, due_day, category_id.
-- Gera as parcelas restantes como lançamentos pendentes a partir do próximo vencimento (recorrente: 12 meses).
create function public.create_debt(p_debt jsonb) returns jsonb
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

  v_first := private.month_of(private.next_due_date(v_due));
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

-- p_patch (snake_case): mesmas chaves de create_debt. Parcelas ainda não pagas acompanham o novo valor, vencimento
-- e categoria; sobram exatamente `total - pagas` pendentes (as pagas ficam como estão).
create function public.update_debt(p_id uuid, p_patch jsonb) returns jsonb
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
      perform private.insert_next_installment(nxt);
    end loop;
  end if;
  return to_jsonb(nxt);
end;
$$;

-- Remove a dívida e as parcelas futuras; o que já foi pago continua no histórico, sem o vínculo.
create function public.remove_debt(p_id uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.debts d where d.id = p_id for update;
  if not found then
    perform private.fail_not_found('Dívida');
  end if;
  if exists (select 1 from public.goals g where g.linked_debt_id = p_id and g.status <> 'archived') then
    perform private.fail_conflict('Há uma meta vinculada a esta dívida. Arquive ou edite a meta primeiro.');
  end if;
  delete from public.transactions where debt_id = p_id and status <> 'paid';
  -- As FKs tiram o vínculo das parcelas pagas e das metas arquivadas.
  delete from public.debts where id = p_id;
end;
$$;

-- Paga a próxima parcela pendente (a mais antiga) com a conta informada. Devolve { debt, transaction }.
create function public.pay_debt_installment(p_debt_id uuid, p_account_id uuid) returns jsonb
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
    perform private.insert_next_installment(v_debt);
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
