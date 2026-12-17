-- Focus na Grana, Fase 2: tabelas, restrições e índices (docs/PLANEJAMENTO-FASE-2.md §3).
--
-- Convenções (§3.1):
--   * snake_case; ids `uuid`; dinheiro em `bigint` (centavos); datas `date`; mês `YYYY-MM` em `text` com CHECK;
--     enums como `text` + CHECK (mais fáceis de evoluir que `create type`).
--   * Toda tabela da pessoa tem `user_id` (padrão `auth.uid()`, FK para `auth.users` com `on delete cascade`),
--     `created_at` e `updated_at` (trigger).
--   * Referências entre tabelas da mesma pessoa usam FK COMPOSTA `(user_id, x_id)`: a RLS sozinha não impede
--     apontar para a categoria de outra pessoa; a FK composta impede.
--   * As FKs "de proteção" (cartão com lançamentos etc.) usam `no action` (e não `restrict`) de propósito: o erro é
--     o mesmo (23503), mas `no action` só confere no fim do comando, então `delete from auth.users` (excluir conta)
--     consegue apagar tudo em cascata de uma vez.
--
-- Funções auxiliares ficam no schema `private` (não exposto pela API); só o contrato (RPCs) fica em `public`.

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles (Settings)

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  theme text not null default 'system' check (theme in ('dark', 'light', 'system')),
  -- Dia de início do mês financeiro (1 a 28).
  month_start_day int not null default 1 check (month_start_day between 1 and 28),
  reduced_motion boolean not null default false,
  mascot_enabled boolean not null default true,
  tips_frequency text not null default 'normal' check (tips_frequency in ('low', 'normal', 'high')),
  display_name text not null default '' check (char_length(display_name) <= 40),
  -- Fuso da pessoa: "hoje" e "atrasado" seguem este fuso no front e no banco.
  timezone text not null default 'America/Sao_Paulo' check (timezone <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- accounts

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null check (type in ('checking', 'savings', 'digital', 'cash', 'benefit')),
  institution text not null default '' check (char_length(institution) <= 60),
  -- Saldo inicial em centavos (pode ser negativo: conta no vermelho).
  initial_balance bigint not null default 0,
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null check (char_length(icon) between 1 and 60),
  include_in_wallet boolean not null default true,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounts_user_id_id_key unique (user_id, id)
);

-- ---------------------------------------------------------------- cards

-- Só os 4 últimos dígitos: não existe coluna para número completo, CVV ou validade.
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 40),
  bank text not null check (char_length(btrim(bank)) between 1 and 60),
  brand text not null check (brand in ('visa', 'mastercard', 'elo', 'amex', 'hipercard', 'other')),
  last4 text not null constraint cards_last4_check check (last4 ~ '^[0-9]{4}$'),
  -- `limit` é palavra reservada: a coluna é `credit_limit` (Card.limit).
  credit_limit bigint not null check (credit_limit > 0),
  -- Sempre a regra mais recente (o histórico fica em `card_rules`).
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  texture text not null check (
    texture in (
      'focus-orange', 'black', 'brushed-metal', 'carbon', 'holographic',
      'gradient-ocean', 'gradient-sunset', 'gradient-forest', 'gradient-violet'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cards_user_id_id_key unique (user_id, id)
);

-- Histórico de fechamento/vencimento (Card.rules). Sem linhas = sempre valeu `cards.closing_day/due_day`.
create table public.card_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null,
  from_invoice_month text not null check (from_invoice_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint card_rules_card_fk foreign key (user_id, card_id) references public.cards (user_id, id) on delete cascade,
  constraint card_rules_card_id_from_invoice_month_key unique (card_id, from_invoice_month)
);

-- ---------------------------------------------------------------- categories e tags

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null check (char_length(icon) between 1 and 60),
  kind text not null check (kind in ('income', 'expense', 'investment')),
  description text not null default '' check (char_length(description) <= 200),
  -- Category.order. Sem valor, um trigger põe na última posição.
  position int not null check (position >= 0),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_user_id_id_key unique (user_id, id)
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  category_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tags_user_id_id_key unique (user_id, id),
  constraint tags_category_fk foreign key (user_id, category_id) references public.categories (user_id, id)
);
create unique index tags_user_id_lower_name_key on public.tags (user_id, lower(name));

-- ---------------------------------------------------------------- debts

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null check (type in ('recurring', 'installment', 'loan')),
  total_amount bigint not null check (total_amount >= 0),
  installment_amount bigint not null check (installment_amount > 0),
  installments_total int not null check (installments_total between 0 and 480),
  installments_paid int not null default 0 check (installments_paid >= 0),
  -- Juros ao mês, em % (ex.: 1.49).
  interest_rate numeric check (interest_rate between 0 and 100),
  due_day int not null check (due_day between 1 and 31),
  category_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint debts_user_id_id_key unique (user_id, id),
  constraint debts_category_fk foreign key (user_id, category_id) references public.categories (user_id, id),
  -- Recorrente não tem número finito de parcelas; as demais precisam de total e não passam dele.
  constraint debts_installments_check check (
    type = 'recurring' or (installments_total >= 1 and installments_paid <= installments_total)
  )
);

-- ---------------------------------------------------------------- transactions

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'fixed', 'variable')),
  -- Sempre positivo: o sentido (entrada/saída) vem de `kind`.
  amount bigint not null check (amount > 0),
  date date not null,
  description text not null check (char_length(btrim(description)) between 1 and 120),
  category_id uuid not null,
  payment_method text not null check (payment_method in ('debit', 'pix', 'cash', 'credit')),
  account_id uuid,
  card_id uuid,
  installment_n int,
  installment_total int,
  recurrence_frequency text check (recurrence_frequency in ('monthly', 'yearly')),
  recurrence_end_date date,
  -- `overdue` NÃO é gravado: é calculado na leitura (pendente com data/vencimento passado).
  status text not null default 'pending' check (status in ('paid', 'pending')),
  -- Agrupa as parcelas de uma mesma compra parcelada no crédito.
  purchase_id uuid,
  debt_id uuid,
  -- Mês (de fechamento) da fatura em que o lançamento de crédito cai; gravado na criação.
  invoice_month text check (invoice_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_user_id_id_key unique (user_id, id),
  constraint transactions_category_fk foreign key (user_id, category_id) references public.categories (user_id, id),
  constraint transactions_account_fk foreign key (user_id, account_id) references public.accounts (user_id, id),
  constraint transactions_card_fk foreign key (user_id, card_id) references public.cards (user_id, id),
  -- Apagar a dívida mantém o que já foi pago, sem o vínculo.
  constraint transactions_debt_fk foreign key (user_id, debt_id) references public.debts (user_id, id)
    on delete set null (debt_id),
  constraint transactions_installment_check check (
    (installment_n is null) = (installment_total is null)
    and (installment_n is null or (installment_n >= 1 and installment_total >= installment_n and installment_total <= 480))
  ),
  constraint transactions_recurrence_check check (recurrence_end_date is null or recurrence_frequency is not null),
  -- Crédito: cartão e mês da fatura, nunca conta, nunca receita. Fora do crédito: sem cartão nem fatura.
  constraint transactions_credit_check check (
    case
      when payment_method = 'credit' then
        card_id is not null and invoice_month is not null and account_id is null and kind <> 'income'
      else card_id is null and invoice_month is null
    end
  ),
  -- Pago fora do crédito precisa de conta (no crédito, quem paga é a fatura).
  constraint transactions_paid_account_check check (
    status <> 'paid' or payment_method = 'credit' or account_id is not null
  )
);

create table public.transaction_tags (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (transaction_id, tag_id),
  constraint transaction_tags_transaction_fk foreign key (user_id, transaction_id)
    references public.transactions (user_id, id) on delete cascade,
  constraint transaction_tags_tag_fk foreign key (user_id, tag_id)
    references public.tags (user_id, id) on delete cascade
);

-- ---------------------------------------------------------------- investments

create table public.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null check (
    type in ('emergency_reserve', 'cdb', 'treasury', 'lci_lca', 'stocks', 'reits', 'crypto', 'pension', 'other')
  ),
  institution text not null check (char_length(btrim(institution)) between 1 and 60),
  invested_amount bigint not null check (invested_amount >= 0),
  current_amount bigint not null check (current_amount >= 0),
  date date not null,
  maturity date,
  liquidity text not null check (liquidity in ('daily', 'd1', 'd2', 'd30', 'at_maturity')),
  goal text check (char_length(goal) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint investments_user_id_id_key unique (user_id, id),
  constraint investments_maturity_check check (maturity is null or maturity >= date)
);

-- ---------------------------------------------------------------- goals

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  target_amount bigint not null check (target_amount >= 0),
  initial_amount bigint not null default 0 check (initial_amount >= 0),
  deadline date not null,
  -- Goal.createdAt (data de início da meta; `created_at` é o carimbo de gravação).
  start_date date not null,
  kind text not null check (kind in ('reserve', 'trip', 'purchase', 'payoff', 'investment', 'custom')),
  icon text not null check (char_length(icon) between 1 and 60),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  cover text check (char_length(cover) <= 300),
  description text not null default '' check (char_length(description) <= 300),
  funding_mode text not null check (funding_mode in ('manual', 'monthly', 'linkedInvestments', 'linkedDebt')),
  monthly_contribution bigint check (monthly_contribution > 0),
  linked_debt_id uuid,
  milestones int[] not null default '{25,50,75,100}',
  -- 1 = mais prioritária. Sem valor, um trigger põe na última posição.
  priority int not null check (priority >= 1),
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goals_user_id_id_key unique (user_id, id),
  -- Apagar a dívida só tira o vínculo; a RPC/trigger recusa se a meta está ativa.
  constraint goals_linked_debt_fk foreign key (user_id, linked_debt_id) references public.debts (user_id, id)
    on delete set null (linked_debt_id),
  -- Metas arquivadas escapam destas regras: dá para arquivar e depois apagar o investimento/dívida vinculado.
  constraint goals_target_check check (status = 'archived' or funding_mode = 'linkedDebt' or target_amount > 0),
  constraint goals_monthly_check check (status = 'archived' or funding_mode <> 'monthly' or monthly_contribution is not null),
  constraint goals_linked_debt_check check (status = 'archived' or funding_mode <> 'linkedDebt' or linked_debt_id is not null)
);
-- Prioridade única entre as metas não arquivadas (o `reorder` troca em duas fases).
create unique index goals_user_id_priority_key on public.goals (user_id, priority) where status <> 'archived';

create table public.goal_investments (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  investment_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (goal_id, investment_id),
  constraint goal_investments_goal_fk foreign key (user_id, goal_id)
    references public.goals (user_id, id) on delete cascade,
  constraint goal_investments_investment_fk foreign key (user_id, investment_id)
    references public.investments (user_id, id) on delete cascade
);

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  amount bigint not null check (amount > 0),
  date date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goal_contributions_goal_fk foreign key (user_id, goal_id)
    references public.goals (user_id, id) on delete cascade
);

-- ---------------------------------------------------------------- movimentos da carteira

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount bigint not null check (amount > 0),
  date date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transfers_from_account_fk foreign key (user_id, from_account_id) references public.accounts (user_id, id),
  constraint transfers_to_account_fk foreign key (user_id, to_account_id) references public.accounts (user_id, id),
  constraint transfers_accounts_check check (from_account_id <> to_account_id)
);

create table public.balance_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  -- Com sinal: + aumenta, - reduz.
  amount bigint not null check (amount <> 0),
  date date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint balance_adjustments_account_fk foreign key (user_id, account_id) references public.accounts (user_id, id)
);

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null,
  account_id uuid not null,
  invoice_month text not null check (invoice_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  amount bigint not null check (amount > 0),
  date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoice_payments_card_fk foreign key (user_id, card_id) references public.cards (user_id, id),
  constraint invoice_payments_account_fk foreign key (user_id, account_id) references public.accounts (user_id, id),
  -- Impede pagar a mesma fatura duas vezes.
  constraint invoice_payments_card_id_invoice_month_key unique (card_id, invoice_month)
);

-- ---------------------------------------------------------------- tips (global, sem user_id)

create table public.tips (
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 600),
  tags text[] not null default '{}',
  trigger_status text check (
    trigger_status in (
      'idle', 'wave', 'happy', 'celebrate', 'proud', 'thinking', 'pointing', 'worried', 'alert', 'sad',
      'sleeping', 'counting', 'investing', 'searching', 'avatar'
    )
  ),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- índices (políticas RLS e FKs)
-- Toda FK composta tem índice começando por `user_id`: serve à política, ao join e ao `on delete`.

create index card_rules_user_id_card_id_idx on public.card_rules (user_id, card_id);
create index categories_user_id_position_idx on public.categories (user_id, position);
create index tags_user_id_category_id_idx on public.tags (user_id, category_id);
create index debts_user_id_category_id_idx on public.debts (user_id, category_id);
create index transactions_user_id_date_idx on public.transactions (user_id, date desc);
create index transactions_user_id_card_id_invoice_month_idx on public.transactions (user_id, card_id, invoice_month);
create index transactions_user_id_category_id_idx on public.transactions (user_id, category_id);
create index transactions_user_id_account_id_idx on public.transactions (user_id, account_id);
create index transactions_user_id_debt_id_idx on public.transactions (user_id, debt_id);
create index transactions_user_id_purchase_id_idx on public.transactions (user_id, purchase_id);
create index transaction_tags_user_id_tag_id_idx on public.transaction_tags (user_id, tag_id);
create index goals_user_id_linked_debt_id_idx on public.goals (user_id, linked_debt_id);
create index goal_investments_user_id_investment_id_idx on public.goal_investments (user_id, investment_id);
create index goal_contributions_user_id_goal_id_idx on public.goal_contributions (user_id, goal_id);
create index transfers_user_id_from_idx on public.transfers (user_id, from_account_id);
create index transfers_user_id_to_idx on public.transfers (user_id, to_account_id);
create index balance_adjustments_user_id_account_id_idx on public.balance_adjustments (user_id, account_id);
create index invoice_payments_user_id_card_id_idx on public.invoice_payments (user_id, card_id);
create index invoice_payments_user_id_account_id_idx on public.invoice_payments (user_id, account_id);
create index investments_user_id_idx on public.investments (user_id);
create index accounts_user_id_idx on public.accounts (user_id);
create index cards_user_id_idx on public.cards (user_id);

-- ---------------------------------------------------------------- updated_at

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'accounts', 'cards', 'card_rules', 'categories', 'tags', 'debts', 'transactions', 'investments',
    'goals', 'goal_contributions', 'transfers', 'balance_adjustments', 'invoice_payments'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;
