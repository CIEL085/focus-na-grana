-- RPCs de lançamentos: criar (parcelado, recorrente, vários de uma vez), editar, remover, marcar pago/pendente.
-- Todas `security invoker` (respeitam a RLS de quem chama) e `set search_path = ''`.
-- Mensagens de erro iguais às do mock (src/services/mock), para a suíte de contrato valer nas duas implementações.
--
-- Formato dos parâmetros jsonb: chaves em snake_case (nomes das colunas), ver docs/fase-2/BANCO.md.

-- ---------------------------------------------------------------- leitura de campos do jsonb

create function private.json_cents(p_item jsonb, p_key text, p_field text) returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := p_item -> p_key;
begin
  if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) then
    perform private.fail_validation(p_field, 'Informe o valor em centavos (número inteiro).');
  end if;
  return (v #>> '{}')::numeric::bigint;
end;
$$;

-- Data opcional `YYYY-MM-DD` (ausente ou null = null).
create function private.json_date(p_item jsonb, p_key text, p_field text) returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := p_item ->> p_key;
  d date;
begin
  if v is null then
    return null;
  end if;
  if v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin
      d := v::date;
    exception when others then
      d := null;
    end;
  end if;
  if d is null then
    perform private.fail_validation(p_field, 'Data inválida (use AAAA-MM-DD).');
  end if;
  return d;
end;
$$;

create function private.json_uuid(p_item jsonb, p_key text, p_field text) returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(p_item ->> p_key, '');
begin
  if v is null then
    return null;
  end if;
  begin
    return v::uuid;
  exception when others then
    perform private.fail_validation(p_field, 'Identificador inválido.');
  end;
  return null;
end;
$$;

create function private.json_uuids(p_item jsonb, p_key text, p_field text) returns uuid[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := p_item -> p_key;
  e text;
  result uuid[] := '{}';
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return result;
  end if;
  if jsonb_typeof(v) <> 'array' then
    perform private.fail_validation(p_field, 'Envie uma lista de identificadores.');
  end if;
  for e in select jsonb_array_elements_text(v) loop
    begin
      result := result || e::uuid;
    exception when others then
      perform private.fail_validation(p_field, 'Identificador inválido.');
    end;
  end loop;
  return (select coalesce(array_agg(distinct u), '{}') from unnest(result) u);
end;
$$;

-- ---------------------------------------------------------------- regras de um lançamento

-- Regras que cruzam campos (checkTransactionRules de src/types/schemas.ts).
create function private.assert_transaction_rules(
  p_kind text, p_method text, p_account uuid, p_card uuid, p_installments int, p_amount bigint, p_status text
) returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_installments is not null and p_amount is not null and p_amount < p_installments then
    perform private.fail_validation('amount', 'O valor é pequeno demais: cada parcela precisa ter ao menos R$ 0,01.');
  end if;
  if p_method = 'credit' then
    if p_kind = 'income' then
      perform private.fail_validation('paymentMethod', 'Receita não pode ser no crédito.');
    end if;
    if p_card is null then
      perform private.fail_validation('cardId', 'Escolha o cartão.');
    end if;
    if p_account is not null then
      perform private.fail_validation(
        'accountId', 'Compra no crédito não sai de uma conta; ela sai quando a fatura é paga.'
      );
    end if;
    return;
  end if;
  if p_card is not null then
    perform private.fail_validation('cardId', 'Só compras no crédito usam cartão.');
  end if;
  if p_installments is not null and p_installments > 1 then
    perform private.fail_validation('installments', 'Parcelamento só vale para o crédito.');
  end if;
  if p_status = 'paid' and p_account is null then
    perform private.fail_validation('accountId', 'Informe a conta.');
  end if;
end;
$$;

-- Tudo que o lançamento referencia existe (e é da pessoa: a RLS esconde o resto) e está utilizável.
create function private.assert_transaction_refs(
  p_kind text, p_category uuid, p_tags uuid[], p_account uuid, p_card uuid, p_debt uuid
) returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_cat record;
  v_acc record;
  v_tag uuid;
begin
  select c.kind, c.archived into v_cat from public.categories c where c.id = p_category;
  if not found then
    perform private.fail_validation('categoryId', 'Categoria não encontrada.');
  end if;
  if v_cat.archived then
    perform private.fail_validation('categoryId', 'Esta categoria está arquivada.');
  end if;
  if (p_kind = 'income') <> (v_cat.kind = 'income') then
    perform private.fail_validation(
      'categoryId',
      case when p_kind = 'income' then 'Escolha uma categoria de receita.' else 'Escolha uma categoria de despesa.' end
    );
  end if;
  foreach v_tag in array coalesce(p_tags, '{}') loop
    if not exists (select 1 from public.tags t where t.id = v_tag) then
      perform private.fail_validation('tagIds', 'Tag não encontrada.');
    end if;
  end loop;
  if p_account is not null then
    select a.archived into v_acc from public.accounts a where a.id = p_account;
    if not found then
      perform private.fail_validation('accountId', 'Conta não encontrada.');
    end if;
    if v_acc.archived then
      perform private.fail_validation('accountId', 'Esta conta está arquivada.');
    end if;
  end if;
  if p_card is not null and not exists (select 1 from public.cards c where c.id = p_card) then
    perform private.fail_validation('cardId', 'Cartão não encontrado.');
  end if;
  if p_debt is not null and not exists (select 1 from public.debts d where d.id = p_debt) then
    perform private.fail_validation('debtId', 'Dívida não encontrada.');
  end if;
end;
$$;

-- Parcela de dívida: só despesa, fora do crédito e com o valor da parcela (senão o contador da dívida mente).
create function private.assert_debt_link(p_kind text, p_method text, p_amount bigint, p_debt uuid) returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_installment bigint;
begin
  if p_debt is null then
    return;
  end if;
  select d.installment_amount into v_installment from public.debts d where d.id = p_debt;
  if not found then
    return;
  end if;
  if p_kind = 'income' then
    perform private.fail_validation('kind', 'A parcela de uma dívida é uma despesa, não uma receita.');
  end if;
  if p_method = 'credit' then
    perform private.fail_validation('paymentMethod', 'A parcela de uma dívida não é paga no crédito.');
  end if;
  if p_amount <> v_installment then
    perform private.fail_validation(
      'amount', format('O valor deve ser o da parcela da dívida (%s).', private.format_brl(v_installment))
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------- criar

-- Cria um lançamento (e todas as parcelas, no crédito parcelado). Devolve os ids na ordem de criação.
create function private.create_one_transaction(p_item jsonb) returns uuid[]
language plpgsql
set search_path = ''
as $$
declare
  v_kind text := p_item ->> 'kind';
  v_method text := p_item ->> 'payment_method';
  v_description text := btrim(coalesce(p_item ->> 'description', ''));
  v_amount bigint := private.json_cents(p_item, 'amount', 'amount');
  v_date date := private.json_date(p_item, 'date', 'date');
  v_category uuid := private.json_uuid(p_item, 'category_id', 'categoryId');
  v_account uuid := private.json_uuid(p_item, 'account_id', 'accountId');
  v_card uuid := private.json_uuid(p_item, 'card_id', 'cardId');
  v_debt uuid := private.json_uuid(p_item, 'debt_id', 'debtId');
  v_tags uuid[] := private.json_uuids(p_item, 'tag_ids', 'tagIds');
  v_installments int;
  v_status_in text := nullif(p_item ->> 'status', '');
  v_freq text := nullif(p_item ->> 'recurrence_frequency', '');
  v_end date := private.json_date(p_item, 'recurrence_end_date', 'recurrence.endDate');
  v_count int;
  v_status text;
  v_purchase uuid;
  v_base bigint;
  v_rem bigint;
  v_id uuid;
  v_ids uuid[] := '{}';
  i int;
begin
  begin
    v_installments := (p_item ->> 'installments')::int;
  exception when others then
    perform private.fail_validation('installments', 'Informe o número de parcelas.');
  end;

  if v_kind is null or v_kind not in ('income', 'fixed', 'variable') then
    perform private.fail_validation('kind', 'Tipo de lançamento inválido.');
  end if;
  if v_amount <= 0 then
    perform private.fail_validation('amount', 'O valor deve ser maior que zero.');
  end if;
  if v_date is null then
    perform private.fail_validation('date', 'Data inválida (use AAAA-MM-DD).');
  end if;
  if v_description = '' then
    perform private.fail_validation('description', 'Informe a descrição.');
  end if;
  if char_length(v_description) > 120 then
    perform private.fail_validation('description', 'Máximo de 120 caracteres.');
  end if;
  if v_category is null then
    perform private.fail_validation('categoryId', 'Identificador obrigatório.');
  end if;
  if v_method is null or v_method not in ('debit', 'pix', 'cash', 'credit') then
    perform private.fail_validation('paymentMethod', 'Forma de pagamento inválida.');
  end if;
  if v_status_in is not null and v_status_in not in ('paid', 'pending', 'overdue') then
    perform private.fail_validation('status', 'Status inválido.');
  end if;
  if v_installments is not null and v_installments < 1 then
    perform private.fail_validation('installments', 'Informe ao menos 1 parcela.');
  end if;
  if v_installments is not null and v_installments > 48 then
    perform private.fail_validation('installments', 'Máximo de 48 parcelas.');
  end if;
  if v_freq is not null and v_freq not in ('monthly', 'yearly') then
    perform private.fail_validation('recurrence.frequency', 'Frequência inválida.');
  end if;

  perform private.assert_transaction_rules(v_kind, v_method, v_account, v_card, v_installments, v_amount, v_status_in);
  perform private.assert_transaction_refs(v_kind, v_category, v_tags, v_account, v_card, v_debt);
  v_count := coalesce(v_installments, 1);

  if v_method = 'credit' then
    -- Fatura paga é fechada: não aceita compra nova nem retroativa nela.
    for i in 0 .. v_count - 1 loop
      if private.is_invoice_paid(v_card, private.invoice_month_for_card(v_card, v_date, i)) then
        perform private.fail_conflict(
          format(
            'A fatura de %s deste cartão já foi paga. Use uma data posterior ao fechamento.',
            private.invoice_month_for_card(v_card, v_date, i)
          )
        );
      end if;
    end loop;
  end if;

  perform private.assert_debt_link(v_kind, v_method, v_amount, v_debt);

  v_status := case
    when v_method = 'credit' then 'pending'
    when v_status_in = 'overdue' then 'pending'
    else coalesce(
      v_status_in,
      case when v_date <= private.user_today() and v_account is not null then 'paid' else 'pending' end
    )
  end;
  if v_count > 1 then
    v_purchase := gen_random_uuid();
    v_freq := null;
    v_end := null;
  end if;

  -- Os centavos que sobram da divisão vão na 1ª parcela (src/lib/money.ts, splitInstallments).
  v_base := v_amount / v_count;
  v_rem := v_amount - v_base * v_count;
  for i in 1 .. v_count loop
    insert into public.transactions (
      kind, amount, date, description, category_id, payment_method, account_id, card_id,
      installment_n, installment_total, recurrence_frequency, recurrence_end_date,
      status, purchase_id, debt_id, invoice_month
    ) values (
      v_kind,
      case when i = 1 then v_base + v_rem else v_base end,
      v_date, v_description, v_category, v_method, v_account, v_card,
      case when v_count > 1 then i end,
      case when v_count > 1 then v_count end,
      v_freq, v_end,
      v_status, v_purchase, v_debt,
      case when v_method = 'credit' then private.invoice_month_for_card(v_card, v_date, i - 1) end
    ) returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  insert into public.transaction_tags (transaction_id, tag_id)
  select t.id, g.tag_id from unnest(v_ids) as t (id) cross join unnest(v_tags) as g (tag_id);

  return v_ids;
end;
$$;

-- p_items: array de objetos (um por lançamento). Valida e grava tudo numa transação: se um falhar, nenhum é gravado.
-- Devolve os lançamentos criados (uma linha por parcela), cada um com `tag_ids`.
create function public.create_transactions(p_items jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_ids uuid[] := '{}';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    perform private.fail_validation('items', 'Envie uma lista de lançamentos.');
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      perform private.fail_validation('items', 'Lançamento inválido.');
    end if;
    v_ids := v_ids || private.create_one_transaction(v_item);
  end loop;
  return private.transactions_json(v_ids);
end;
$$;

-- ---------------------------------------------------------------- marcar pago / pendente

create function private.mark_paid(p_id uuid, p_account uuid) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_tx public.transactions;
  v_archived boolean;
begin
  select * into v_tx from public.transactions where id = p_id for update;
  if not found then
    perform private.fail_not_found('Lançamento');
  end if;
  if v_tx.payment_method = 'credit' then
    perform private.fail_conflict('Compras no crédito são pagas junto com a fatura do cartão.');
  end if;
  select a.archived into v_archived from public.accounts a where a.id = p_account;
  if not found then
    perform private.fail_not_found('Conta');
  end if;
  if v_archived then
    perform private.fail_conflict('Escolha uma conta que não esteja arquivada.');
  end if;
  if v_tx.status = 'paid' and v_tx.account_id = p_account then
    return;
  end if;
  -- O contador de parcelas pagas da dívida é mantido por trigger.
  update public.transactions set status = 'paid', account_id = p_account where id = p_id;
end;
$$;

create function private.mark_pending(p_id uuid) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_tx public.transactions;
begin
  select * into v_tx from public.transactions where id = p_id for update;
  if not found then
    perform private.fail_not_found('Lançamento');
  end if;
  if v_tx.payment_method = 'credit' then
    perform private.fail_conflict(
      'Compras no crédito só voltam a pendente desfazendo o pagamento da fatura.'
    );
  end if;
  if v_tx.status <> 'paid' then
    return;
  end if;
  update public.transactions set status = 'pending' where id = p_id;
end;
$$;

-- Marca como paga/recebida. A conta vem do parâmetro ou do próprio lançamento; a data (vencimento) não muda.
create function public.mark_transaction_paid(p_id uuid, p_account_id uuid default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_account uuid;
begin
  select coalesce(p_account_id, t.account_id) into v_account from public.transactions t where t.id = p_id;
  if not found then
    perform private.fail_not_found('Lançamento');
  end if;
  if v_account is null then
    perform private.fail_validation('accountId', 'Informe a conta.');
  end if;
  perform private.mark_paid(p_id, v_account);
  return private.transaction_json(p_id);
end;
$$;

create function public.mark_transaction_pending(p_id uuid) returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform private.mark_pending(p_id);
  return private.transaction_json(p_id);
end;
$$;

-- ---------------------------------------------------------------- remover

-- Com `p_whole_purchase`, remove todas as parcelas da compra. Compra em fatura já paga não sai.
create function public.remove_transaction(p_id uuid, p_whole_purchase boolean default false) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_tx public.transactions;
  v_ids uuid[];
begin
  select * into v_tx from public.transactions where id = p_id for update;
  if not found then
    perform private.fail_not_found('Lançamento');
  end if;
  if coalesce(p_whole_purchase, false) and v_tx.purchase_id is not null then
    select array_agg(t.id) into v_ids from public.transactions t where t.purchase_id = v_tx.purchase_id;
  else
    v_ids := array[p_id];
  end if;
  if exists (
    select 1
    from public.transactions t
    where t.id = any (v_ids) and t.payment_method = 'credit' and private.is_invoice_paid(t.card_id, t.invoice_month)
  ) then
    perform private.fail_conflict('Há compras em uma fatura já paga; elas não podem ser removidas.');
  end if;
  -- Tags saem em cascata; o contador da dívida acompanha por trigger.
  delete from public.transactions where id = any (v_ids);
end;
$$;

-- ---------------------------------------------------------------- editar

-- Edita um lançamento. p_patch: só as chaves que mudam (snake_case): kind, amount, date, description, category_id,
-- tag_ids, payment_method, account_id (null tira a conta), card_id, recurrence_frequency, recurrence_end_date,
-- status ('paid' | 'pending' | 'overdue'), debt_id. Chave ausente ou null = não mexe (exceto account_id).
-- Descrição, categoria e tags valem para a compra inteira (menos parcelas de fatura paga); data e cartão também.
create function public.update_transaction(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  cur public.transactions;
  sib public.transactions;
  s uuid;
  v_credit boolean;
  v_new_status text := nullif(p_patch ->> 'status', '');
  m_kind text;
  m_amount bigint;
  m_date date;
  m_description text;
  m_category uuid;
  m_method text;
  m_account uuid;
  m_card uuid;
  m_debt uuid;
  m_freq text;
  m_end date;
  m_tags uuid[];
  m_invoice text;
  m_status text;
  v_rule_status text;
  v_siblings uuid[] := '{}';
  v_changes_date boolean;
  v_changes_card boolean;
  v_moves boolean;
  v_text_edit boolean;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform private.fail_validation('patch', 'Envie os campos a alterar.');
  end if;
  select * into cur from public.transactions where id = p_id for update;
  if not found then
    perform private.fail_not_found('Lançamento');
  end if;
  v_credit := cur.payment_method = 'credit';

  m_kind := coalesce(p_patch ->> 'kind', cur.kind);
  m_amount := case when p_patch ->> 'amount' is not null then private.json_cents(p_patch, 'amount', 'amount') else cur.amount end;
  m_date := coalesce(private.json_date(p_patch, 'date', 'date'), cur.date);
  m_description := btrim(coalesce(p_patch ->> 'description', cur.description));
  m_category := coalesce(private.json_uuid(p_patch, 'category_id', 'categoryId'), cur.category_id);
  m_method := coalesce(p_patch ->> 'payment_method', cur.payment_method);
  m_account := case when p_patch ? 'account_id' then private.json_uuid(p_patch, 'account_id', 'accountId') else cur.account_id end;
  m_card := coalesce(private.json_uuid(p_patch, 'card_id', 'cardId'), cur.card_id);
  m_debt := coalesce(private.json_uuid(p_patch, 'debt_id', 'debtId'), cur.debt_id);
  if nullif(p_patch ->> 'recurrence_frequency', '') is not null then
    m_freq := p_patch ->> 'recurrence_frequency';
    m_end := private.json_date(p_patch, 'recurrence_end_date', 'recurrence.endDate');
  else
    m_freq := cur.recurrence_frequency;
    m_end := cur.recurrence_end_date;
  end if;
  m_tags := case
    when p_patch ? 'tag_ids' then private.json_uuids(p_patch, 'tag_ids', 'tagIds')
    else array(select tt.tag_id from public.transaction_tags tt where tt.transaction_id = p_id)
  end;

  if m_kind not in ('income', 'fixed', 'variable') then
    perform private.fail_validation('kind', 'Tipo de lançamento inválido.');
  end if;
  if m_method not in ('debit', 'pix', 'cash', 'credit') then
    perform private.fail_validation('paymentMethod', 'Forma de pagamento inválida.');
  end if;
  if m_amount <= 0 then
    perform private.fail_validation('amount', 'O valor deve ser maior que zero.');
  end if;
  if m_description = '' then
    perform private.fail_validation('description', 'Informe a descrição.');
  end if;
  if char_length(m_description) > 120 then
    perform private.fail_validation('description', 'Máximo de 120 caracteres.');
  end if;
  if v_new_status is not null and v_new_status not in ('paid', 'pending', 'overdue') then
    perform private.fail_validation('status', 'Status inválido.');
  end if;

  if v_credit then
    if private.is_invoice_paid(cur.card_id, cur.invoice_month) then
      perform private.fail_conflict('Esta compra está em uma fatura já paga e não pode ser alterada.');
    end if;
    if v_new_status is not null then
      perform private.fail_conflict('O status de compras no crédito depende do pagamento da fatura.');
    end if;
  end if;
  if (m_method = 'credit') <> v_credit then
    perform private.fail_conflict(
      'Para trocar entre crédito e outras formas de pagamento, exclua o lançamento e lance de novo.'
    );
  end if;
  if m_debt is distinct from cur.debt_id and cur.status = 'paid' then
    perform private.fail_conflict('Parcela já paga não muda de dívida: desfaça o pagamento antes.');
  end if;

  if cur.purchase_id is not null then
    v_siblings := array(
      select t.id from public.transactions t
      where t.purchase_id = cur.purchase_id and t.id <> p_id
      order by t.installment_n, t.id
    );
  end if;
  v_changes_date := m_date <> cur.date;
  v_changes_card := m_card is distinct from cur.card_id;
  v_moves := cardinality(v_siblings) > 0 and (v_changes_date or v_changes_card);
  if v_moves and exists (
    select 1 from public.transactions t
    where t.id = any (v_siblings) and private.is_invoice_paid(t.card_id, t.invoice_month)
  ) then
    perform private.fail_conflict(
      'Há parcelas desta compra em fatura já paga: a data e o cartão da compra não podem mudar.'
    );
  end if;

  -- Valida com o status que vai ficar (pago -> pendente sem conta no mesmo salvamento é válido).
  v_rule_status := case when not v_credit and coalesce(v_new_status, cur.status) = 'paid' then 'paid' else 'pending' end;
  perform private.assert_transaction_rules(m_kind, m_method, m_account, m_card, null, m_amount, v_rule_status);
  perform private.assert_transaction_refs(m_kind, m_category, m_tags, m_account, m_card, m_debt);
  if p_patch ? 'debt_id' or p_patch ? 'amount' or p_patch ? 'kind' then
    perform private.assert_debt_link(m_kind, m_method, m_amount, m_debt);
  end if;

  m_invoice := cur.invoice_month;
  if v_credit and (v_changes_date or v_changes_card) then
    m_invoice := private.invoice_month_for_card(m_card, m_date, coalesce(cur.installment_n, 1) - 1);
    if private.is_invoice_paid(m_card, m_invoice) then
      perform private.fail_conflict('A nova data cai em uma fatura já paga.');
    end if;
  end if;
  m_status := case
    when v_credit then cur.status
    when v_new_status = 'paid' then 'paid'
    when v_new_status in ('pending', 'overdue') then 'pending'
    else cur.status
  end;

  update public.transactions
     set kind = m_kind, amount = m_amount, date = m_date, description = m_description, category_id = m_category,
         payment_method = m_method, account_id = m_account, card_id = m_card, recurrence_frequency = m_freq,
         recurrence_end_date = m_end, debt_id = m_debt, invoice_month = m_invoice, status = m_status
   where id = p_id;
  if p_patch ? 'tag_ids' then
    delete from public.transaction_tags where transaction_id = p_id;
    insert into public.transaction_tags (transaction_id, tag_id) select p_id, g from unnest(m_tags) g;
  end if;

  v_text_edit := p_patch ->> 'description' is not null or p_patch ->> 'category_id' is not null or p_patch ? 'tag_ids';
  foreach s in array v_siblings loop
    select * into sib from public.transactions where id = s;
    if v_text_edit and not (sib.payment_method = 'credit' and private.is_invoice_paid(sib.card_id, sib.invoice_month)) then
      update public.transactions set description = m_description, category_id = m_category where id = s;
      delete from public.transaction_tags where transaction_id = s;
      insert into public.transaction_tags (transaction_id, tag_id) select s, g from unnest(m_tags) g;
    end if;
    if v_moves then
      update public.transactions
         set date = m_date, card_id = m_card,
             invoice_month = private.invoice_month_for_card(m_card, m_date, coalesce(sib.installment_n, 1) - 1)
       where id = s;
    end if;
  end loop;
  if v_moves and exists (
    select 1 from public.transactions t
    where t.id = any (v_siblings) and private.is_invoice_paid(t.card_id, t.invoice_month)
  ) then
    perform private.fail_conflict('A nova data leva alguma parcela para uma fatura já paga.');
  end if;

  return private.transaction_json(p_id);
end;
$$;
