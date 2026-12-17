-- RPCs de cartões (editar com nova regra, pagar fatura) e de contas (transferência, ajuste de saldo).

-- ---------------------------------------------------------------- cartão como jsonb

-- Cartão (colunas da tabela) + `rules`: histórico de regras em ordem cronológica, ou null se nunca mudou.
create function private.card_json(p_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(c) || jsonb_build_object(
    'rules',
    (select jsonb_agg(
        jsonb_build_object('from_invoice_month', r.from_invoice_month, 'closing_day', r.closing_day, 'due_day', r.due_day)
        order by r.from_invoice_month)
     from public.card_rules r where r.card_id = c.id)
  )
  from public.cards c
  where c.id = p_id
$$;

-- ---------------------------------------------------------------- editar cartão

-- p_patch (snake_case): nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture.
-- Mudar fechamento/vencimento vale a partir do próximo ciclo (ou da fatura aberta, se o novo fechamento ainda não
-- passou): grava a regra em `card_rules` e recarimba o mês da fatura dos créditos ainda não pagos a partir dela.
create function public.update_card(p_id uuid, p_patch jsonb) returns jsonb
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
    v_open := private.invoice_month_for_card(p_id, private.user_today());
    v_from := case
      when private.user_today() < private.date_in_month(v_open, v_closing) then v_open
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

-- ---------------------------------------------------------------- pagar fatura

-- Paga a fatura (já fechada) com uma conta: é aqui que o dinheiro do crédito sai da carteira.
-- Trava o cartão (dois pagamentos ao mesmo tempo esperam um ao outro) e confere o total que a pessoa viu.
-- Devolve a linha de invoice_payments.
create function public.pay_invoice(
  p_card_id uuid,
  p_invoice_month text,
  p_account_id uuid,
  p_date date default null,
  p_expected_amount bigint default null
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
  if private.user_today() < v_closing then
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
  v_paid_on := coalesce(p_date, private.user_today());
  if v_paid_on > private.user_today() then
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

-- ---------------------------------------------------------------- contas

-- Saldo da conta ao fim do dia p_date (src/lib/balances.ts, accountBalanceAt): saldo inicial + entradas pagas
-- + transferências recebidas + ajustes - saídas pagas - transferências enviadas - faturas pagas, até a data.
create function private.account_balance_at(p_account uuid, p_date date) returns bigint
language sql
stable
set search_path = ''
as $$
  select a.initial_balance
    + coalesce((select sum(case when t.kind = 'income' then t.amount else -t.amount end)
                from public.transactions t
                where t.account_id = a.id and t.status = 'paid' and t.payment_method <> 'credit' and t.date <= p_date), 0)
    + coalesce((select sum(x.amount) from public.transfers x where x.to_account_id = a.id and x.date <= p_date), 0)
    - coalesce((select sum(x.amount) from public.transfers x where x.from_account_id = a.id and x.date <= p_date), 0)
    + coalesce((select sum(j.amount) from public.balance_adjustments j where j.account_id = a.id and j.date <= p_date), 0)
    - coalesce((select sum(p.amount) from public.invoice_payments p where p.account_id = a.id and p.date <= p_date), 0)
  from public.accounts a
  where a.id = p_account
$$;

-- "Conferi o app do banco e está R$ X": informa o saldo real NA data e grava a diferença com sinal.
create function public.adjust_account_balance(
  p_account_id uuid,
  p_actual_balance bigint,
  p_date date default null,
  p_note text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, private.user_today());
  v_diff bigint;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.balance_adjustments;
begin
  if p_actual_balance is null then
    perform private.fail_validation('actualBalance', 'Informe o valor em centavos (número inteiro).');
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    perform private.fail_validation('note', 'Máximo de 200 caracteres.');
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account_id) then
    perform private.fail_not_found('Conta');
  end if;
  v_diff := p_actual_balance - private.account_balance_at(p_account_id, v_date);
  if v_diff = 0 then
    perform private.fail_validation('actualBalance', 'O saldo informado já é o saldo atual.');
  end if;
  insert into public.balance_adjustments (account_id, amount, date, note)
  values (p_account_id, v_diff, v_date, v_note)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;

-- Transferência entre contas (não é receita nem despesa). Não aceita data futura: muda o saldo na hora.
create function public.transfer_between_accounts(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount bigint,
  p_date date default null,
  p_note text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_from public.accounts;
  v_to public.accounts;
  v_date date := coalesce(p_date, private.user_today());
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
  if v_date > private.user_today() then
    perform private.fail_validation('date', 'A transferência não pode ter data futura.');
  end if;
  insert into public.transfers (from_account_id, to_account_id, amount, date, note)
  values (p_from_account_id, p_to_account_id, p_amount, v_date, v_note)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;
