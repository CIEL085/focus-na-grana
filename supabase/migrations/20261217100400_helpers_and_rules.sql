-- Funções auxiliares (schema `private`) e regras de negócio que precisam valer mesmo para quem grava direto
-- pela API REST (sem passar pelas RPCs): triggers.
--
-- Erros (docs/fase-2/BANCO.md):
--   P0V01  validação; `hint` = nome do campo (camelCase, o mesmo da entidade TS)  -> ValidationError
--   P0C01  conflito com o estado atual                                           -> ConflictError
--   P0N01  registro não encontrado; `hint` = nome da entidade                    -> NotFoundError

-- ---------------------------------------------------------------- erros

create function private.fail_validation(p_field text, p_message text) returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_message using errcode = 'P0V01', hint = p_field;
end;
$$;

create function private.fail_conflict(p_message text) returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_message using errcode = 'P0C01';
end;
$$;

create function private.fail_not_found(p_entity text) returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% não encontrado(a).', p_entity using errcode = 'P0N01', hint = p_entity;
end;
$$;

-- ---------------------------------------------------------------- datas e dinheiro

-- "Hoje" no fuso da pessoa (profiles.timezone). Mesmo critério do front.
create function private.user_today() returns date
language sql
stable
set search_path = ''
as $$
  select (
    now() at time zone coalesce(
      (select p.timezone from public.profiles p where p.id = (select auth.uid())),
      'America/Sao_Paulo'
    )
  )::date
$$;

create function private.month_of(p_date date) returns text
language sql
immutable
set search_path = ''
as $$ select to_char(p_date::timestamp, 'YYYY-MM') $$;

create function private.add_months_ym(p_ym text, p_n int) returns text
language sql
immutable
set search_path = ''
as $$ select to_char(((p_ym || '-01')::date + make_interval(months => p_n))::timestamp, 'YYYY-MM') $$;

create function private.days_in_month(p_ym text) returns int
language sql
immutable
set search_path = ''
as $$ select extract(day from ((p_ym || '-01')::date + interval '1 month' - interval '1 day'))::int $$;

-- Data no mês com o dia pedido, limitado ao último dia (dia 31 em fevereiro vira 28/29).
create function private.date_in_month(p_ym text, p_day int) returns date
language sql
immutable
set search_path = ''
as $$ select (p_ym || '-01')::date + (least(greatest(p_day, 1), private.days_in_month(p_ym)) - 1) $$;

-- "R$ 1.234,56" (com o espaço sem quebra que o Intl do navegador usa), igual a formatBRL de src/lib/money.ts.
create function private.format_brl(p_cents bigint) returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_cents < 0 then '-' else '' end
    || 'R$' || chr(160)
    || regexp_replace((abs(p_cents) / 100)::text, '(\d)(?=(\d{3})+$)', '\1.', 'g')
    || ',' || lpad((abs(p_cents) % 100)::text, 2, '0')
$$;

-- ---------------------------------------------------------------- faturas (regra de src/lib/invoices.ts)

-- Fechamento e vencimento vigentes para a fatura do mês `p_month` (histórico em card_rules, senão a regra atual).
create function private.card_rule_at(p_card_id uuid, p_month text, out closing_day int, out due_day int)
returns record
language sql
stable
set search_path = ''
as $$
  select coalesce(r.closing_day, c.closing_day), coalesce(r.due_day, c.due_day)
  from public.cards c
  left join lateral (
    select cr.closing_day, cr.due_day
    from public.card_rules cr
    where cr.card_id = c.id and cr.from_invoice_month <= p_month
    order by cr.from_invoice_month desc
    limit 1
  ) r on true
  where c.id = p_card_id
$$;

-- Compra com dia ANTERIOR ao fechamento cai na fatura que fecha naquele mês; no dia do fechamento ou depois,
-- na do mês seguinte. `p_index` (0-based) soma meses: a parcela n cai na fatura base + (n - 1).
create function private.invoice_month_for(p_date date, p_closing int, p_index int default 0) returns text
language sql
immutable
set search_path = ''
as $$
  select private.add_months_ym(
    case
      when extract(day from p_date)::int < least(p_closing, private.days_in_month(private.month_of(p_date)))
        then private.month_of(p_date)
      else private.add_months_ym(private.month_of(p_date), 1)
    end,
    p_index
  )
$$;

-- Mês da fatura usando a regra do cartão vigente no mês da compra.
create function private.invoice_month_for_card(p_card_id uuid, p_date date, p_index int default 0) returns text
language sql
stable
set search_path = ''
as $$
  select private.invoice_month_for(
    p_date,
    (private.card_rule_at(p_card_id, private.month_of(p_date))).closing_day,
    p_index
  )
$$;

create function private.invoice_closing_date(p_card_id uuid, p_month text) returns date
language sql
stable
set search_path = ''
as $$ select private.date_in_month(p_month, (private.card_rule_at(p_card_id, p_month)).closing_day) $$;

-- Vencimento: `due_day` do mês do fechamento se `due_day > closing_day`; senão, do mês seguinte.
create function private.invoice_due_date(p_card_id uuid, p_month text) returns date
language sql
stable
set search_path = ''
as $$
  select private.date_in_month(
    case when r.due_day > r.closing_day then p_month else private.add_months_ym(p_month, 1) end,
    r.due_day
  )
  from (select (private.card_rule_at(p_card_id, p_month)).*) r
$$;

create function private.invoice_total(p_card_id uuid, p_month text) returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(t.amount), 0)::bigint
  from public.transactions t
  where t.card_id = p_card_id and t.payment_method = 'credit' and t.invoice_month = p_month
$$;

create function private.is_invoice_paid(p_card_id uuid, p_month text) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.invoice_payments p where p.card_id = p_card_id and p.invoice_month = p_month
  )
$$;

-- ---------------------------------------------------------------- JSON de retorno das RPCs

-- Lançamentos como objeto snake_case (colunas da tabela) + `tag_ids`, na ordem dos ids pedidos.
create function private.transactions_json(p_ids uuid[]) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      to_jsonb(t) || jsonb_build_object(
        'tag_ids',
        coalesce(
          (select jsonb_agg(tt.tag_id order by tt.created_at, tt.tag_id)
           from public.transaction_tags tt where tt.transaction_id = t.id),
          '[]'::jsonb
        )
      )
      order by array_position(p_ids, t.id)
    ),
    '[]'::jsonb
  )
  from public.transactions t
  where t.id = any (p_ids)
$$;

create function private.transaction_json(p_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$ select private.transactions_json(array[p_id]) -> 0 $$;

-- ---------------------------------------------------------------- triggers de ordem (position / priority)

create function private.set_next_position() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.position is null then
    select coalesce(max(c.position) + 1, 0) into new.position
    from public.categories c where c.user_id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger categories_set_next_position before insert on public.categories
  for each row execute function private.set_next_position();

create function private.set_next_priority() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.priority is null then
    select coalesce(max(g.priority) + 1, 1) into new.priority
    from public.goals g where g.user_id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger goals_set_next_priority before insert on public.goals
  for each row execute function private.set_next_priority();

-- ---------------------------------------------------------------- profiles: fuso válido

create function private.check_profile_timezone() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = new.timezone) then
    perform private.fail_validation('timezone', 'Fuso horário inválido.');
  end if;
  return new;
end;
$$;

create trigger profiles_check_timezone before insert or update of timezone on public.profiles
  for each row execute function private.check_profile_timezone();

-- ---------------------------------------------------------------- categorias: tipo só muda se não há uso

create function private.check_category_kind_change() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind is distinct from old.kind and (
    exists (select 1 from public.transactions t where t.category_id = old.id)
    or exists (select 1 from public.debts d where d.category_id = old.id)
  ) then
    perform private.fail_conflict('Esta categoria já tem lançamentos; crie outra do tipo desejado.');
  end if;
  return new;
end;
$$;

create trigger categories_check_kind_change before update of kind on public.categories
  for each row execute function private.check_category_kind_change();

-- ---------------------------------------------------------------- investimentos: não tirar o único vínculo de meta

create function private.check_investment_delete() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_goal_name text;
begin
  -- Em cascata (excluir a conta) não há o que proteger.
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  select g.name into v_goal_name
  from public.goals g
  where g.status <> 'archived'
    and g.funding_mode = 'linkedInvestments'
    and exists (select 1 from public.goal_investments gi where gi.goal_id = g.id and gi.investment_id = old.id)
    and (select count(*) from public.goal_investments gi where gi.goal_id = g.id) = 1
  limit 1;
  if v_goal_name is not null then
    perform private.fail_conflict(
      format('A meta "%s" depende só deste investimento. Vincule outro ou mude a meta antes.', v_goal_name)
    );
  end if;
  return old;
end;
$$;

create trigger investments_check_delete before delete on public.investments
  for each row execute function private.check_investment_delete();

-- ---------------------------------------------------------------- dívidas: contador de parcelas pagas

-- `debts.installments_paid` acompanha os lançamentos da dívida: +1 quando uma parcela vira paga, -1 quando deixa
-- de ser (volta a pendente ou é apagada). Vale para quem grava pela RPC ou direto pela API.
create function private.sync_debt_paid_counter() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A importação grava o contador já pronto (vem do JSON) e desliga este trigger só na própria transação.
  if coalesce(current_setting('private.skip_debt_counter', true), '') = '1' then
    return null;
  end if;

  if tg_op <> 'INSERT' and old.status = 'paid' and old.debt_id is not null
     and not (tg_op = 'UPDATE' and new.status = 'paid' and new.debt_id is not distinct from old.debt_id) then
    update public.debts set installments_paid = greatest(0, installments_paid - 1) where id = old.debt_id;
  end if;

  if tg_op <> 'DELETE' and new.status = 'paid' and new.debt_id is not null
     and not (tg_op = 'UPDATE' and old.status = 'paid' and old.debt_id is not distinct from new.debt_id) then
    update public.debts
       set installments_paid = installments_paid + 1
     where id = new.debt_id and (type = 'recurring' or installments_paid < installments_total);
    if not found then
      perform private.fail_conflict('Esta dívida já está quitada.');
    end if;
  end if;
  return null;
end;
$$;

create trigger transactions_sync_debt_counter after insert or update of status, debt_id or delete on public.transactions
  for each row execute function private.sync_debt_paid_counter();

-- ---------------------------------------------------------------- fatura paga é fechada

-- Compra de crédito em fatura já paga não muda nem some (nem se alguém chamar a API na mão).
create function private.guard_paid_invoice() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.payment_method = 'credit' and private.is_invoice_paid(old.card_id, old.invoice_month) then
    if tg_op = 'DELETE' then
      -- Em cascata (excluir a conta) não há o que proteger.
      if pg_trigger_depth() > 1 then
        return old;
      end if;
      perform private.fail_conflict('Há compras em uma fatura já paga; elas não podem ser removidas.');
    end if;
    perform private.fail_conflict('Esta compra está em uma fatura já paga e não pode ser alterada.');
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger transactions_guard_paid_invoice before update or delete on public.transactions
  for each row execute function private.guard_paid_invoice();
