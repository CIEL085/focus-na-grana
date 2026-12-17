/**
 * Linha do banco (snake_case) ⇄ entidade do app (camelCase). Mapeamento completo em docs/fase-2/BANCO.md §2.
 * Colunas nulas viram campo ausente (o app usa `?:`, não `null`).
 */
import type {
  Account,
  AccountType,
  BalanceAdjustment,
  Card,
  CardBrand,
  CardRule,
  CardTexture,
  Category,
  CategoryKind,
  Debt,
  DebtType,
  Goal,
  GoalContribution,
  GoalFundingMode,
  GoalKind,
  GoalStatus,
  Investment,
  InvestmentType,
  InvoicePayment,
  Liquidity,
  MascotState,
  PaymentMethod,
  Settings,
  Tag,
  Tip,
  Transaction,
  TransactionKind,
  Transfer,
  ThemePreference,
  TipsFrequency,
} from '@/types/entities';

import { withoutUndefined } from '../shared/util';

const opt = <T>(value: T | null | undefined): T | undefined => value ?? undefined;
/** `numeric` pode chegar como texto em alguns clientes; o app usa número. */
const num = (value: number | string | null | undefined): number | undefined =>
  value === null || value === undefined ? undefined : Number(value);

// ------------------------------------------------------------------- linhas

export interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  institution: string;
  initial_balance: number;
  color: string;
  icon: string;
  include_in_wallet: boolean;
  archived: boolean;
}

export interface CardRuleRow {
  from_invoice_month: string;
  closing_day: number;
  due_day: number;
}

export interface CardRow {
  id: string;
  nickname: string;
  bank: string;
  brand: CardBrand;
  last4: string;
  credit_limit: number;
  closing_day: number;
  due_day: number;
  texture: CardTexture;
  /** REST: `select('*, card_rules(...)')`. */
  card_rules?: CardRuleRow[] | null;
  /** RPC (`private.card_json`). */
  rules?: CardRuleRow[] | null;
}

export interface CategoryRow {
  id: string;
  name: string;
  color: string;
  icon: string;
  kind: CategoryKind;
  description: string;
  position: number;
  archived: boolean;
}

export interface TagRow {
  id: string;
  name: string;
  color: string;
  category_id: string | null;
}

export interface TransactionRow {
  id: string;
  kind: TransactionKind;
  amount: number;
  date: string;
  description: string;
  category_id: string;
  payment_method: PaymentMethod;
  account_id: string | null;
  card_id: string | null;
  installment_n: number | null;
  installment_total: number | null;
  recurrence_frequency: 'monthly' | 'yearly' | null;
  recurrence_end_date: string | null;
  status: 'paid' | 'pending';
  purchase_id: string | null;
  debt_id: string | null;
  invoice_month: string | null;
  /** REST: `select('*, transaction_tags(tag_id)')`. */
  transaction_tags?: { tag_id: string }[] | null;
  /** RPC (`private.transactions_json`). */
  tag_ids?: string[] | null;
}

export interface DebtRow {
  id: string;
  name: string;
  type: DebtType;
  total_amount: number;
  installment_amount: number;
  installments_total: number;
  installments_paid: number;
  interest_rate: number | string | null;
  due_day: number;
  category_id: string;
}

export interface InvestmentRow {
  id: string;
  name: string;
  type: InvestmentType;
  institution: string;
  invested_amount: number;
  current_amount: number;
  date: string;
  maturity: string | null;
  liquidity: Liquidity;
  goal: string | null;
  yield_index: 'cdi' | 'selic' | null;
  yield_rate: number | string | null;
}

export interface GoalRow {
  id: string;
  name: string;
  target_amount: number;
  initial_amount: number;
  deadline: string;
  start_date: string;
  kind: GoalKind;
  icon: string;
  color: string;
  cover: string | null;
  description: string;
  funding_mode: GoalFundingMode;
  monthly_contribution: number | null;
  linked_debt_id: string | null;
  milestones: number[];
  priority: number;
  status: GoalStatus;
  /** REST: `select('*, goal_investments(investment_id)')`. */
  goal_investments?: { investment_id: string }[] | null;
  /** RPC (`private.goal_json`). */
  linked_investment_ids?: string[] | null;
  effective_status?: GoalStatus;
}

export interface GoalContributionRow {
  id: string;
  goal_id: string;
  amount: number;
  date: string;
  note: string | null;
}

export interface TransferRow {
  id: string;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  date: string;
  note: string | null;
}

export interface BalanceAdjustmentRow {
  id: string;
  account_id: string;
  amount: number;
  date: string;
  note: string | null;
}

export interface InvoicePaymentRow {
  id: string;
  card_id: string;
  account_id: string;
  invoice_month: string;
  amount: number;
  date: string;
}

export interface TipRow {
  id: string;
  title: string;
  body: string;
  tags: string[];
  trigger_status: MascotState | null;
}

export interface ProfileRow {
  theme: ThemePreference;
  month_start_day: number;
  timezone: string;
  reduced_motion: boolean;
  mascot_enabled: boolean;
  tips_frequency: TipsFrequency;
  display_name: string;
}

// ----------------------------------------------------------------- leitura

export const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  name: r.name,
  type: r.type,
  institution: r.institution,
  initialBalance: r.initial_balance,
  color: r.color,
  icon: r.icon,
  includeInWallet: r.include_in_wallet,
  archived: r.archived,
});

export function toCard(r: CardRow): Card {
  const rules = r.rules ?? r.card_rules ?? [];
  const history: CardRule[] = [...rules]
    .sort((a, b) => a.from_invoice_month.localeCompare(b.from_invoice_month))
    .map((x) => ({ fromInvoiceMonth: x.from_invoice_month, closingDay: x.closing_day, dueDay: x.due_day }));
  return {
    id: r.id,
    nickname: r.nickname,
    bank: r.bank,
    brand: r.brand,
    last4: r.last4,
    limit: r.credit_limit,
    closingDay: r.closing_day,
    dueDay: r.due_day,
    ...(history.length > 0 && { rules: history }),
    texture: r.texture,
  };
}

export const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  color: r.color,
  icon: r.icon,
  kind: r.kind,
  description: r.description,
  order: r.position,
  archived: r.archived,
});

export const toTag = (r: TagRow): Tag =>
  withoutUndefined({ id: r.id, name: r.name, color: r.color, categoryId: opt(r.category_id) });

export function toTransaction(r: TransactionRow): Transaction {
  const tagIds = r.tag_ids ?? r.transaction_tags?.map((t) => t.tag_id) ?? [];
  return withoutUndefined({
    id: r.id,
    kind: r.kind,
    amount: r.amount,
    date: r.date,
    description: r.description,
    categoryId: r.category_id,
    tagIds,
    paymentMethod: r.payment_method,
    accountId: opt(r.account_id),
    cardId: opt(r.card_id),
    installment:
      r.installment_n !== null && r.installment_total !== null
        ? { n: r.installment_n, total: r.installment_total }
        : undefined,
    recurrence:
      r.recurrence_frequency === null
        ? undefined
        : withoutUndefined({ frequency: r.recurrence_frequency, endDate: opt(r.recurrence_end_date) }),
    status: r.status,
    purchaseId: opt(r.purchase_id),
    debtId: opt(r.debt_id),
    invoiceMonth: opt(r.invoice_month),
  });
}

export const toDebt = (r: DebtRow): Debt =>
  withoutUndefined({
    id: r.id,
    name: r.name,
    type: r.type,
    totalAmount: r.total_amount,
    installmentAmount: r.installment_amount,
    installmentsTotal: r.installments_total,
    installmentsPaid: r.installments_paid,
    interestRate: num(r.interest_rate),
    dueDay: r.due_day,
    categoryId: r.category_id,
  });

export const toInvestment = (r: InvestmentRow): Investment =>
  withoutUndefined({
    id: r.id,
    name: r.name,
    type: r.type,
    institution: r.institution,
    investedAmount: r.invested_amount,
    currentAmount: r.current_amount,
    date: r.date,
    maturity: opt(r.maturity),
    liquidity: r.liquidity,
    goal: opt(r.goal),
    yieldIndex: opt(r.yield_index),
    yieldRate: num(r.yield_rate),
  });

/** Meta vinda do REST (o status é o gravado; o efetivo vem de `src/lib/goals`) ou de uma RPC (`effective_status`). */
export function toGoal(r: GoalRow): Goal {
  const linkedIds = r.linked_investment_ids ?? r.goal_investments?.map((g) => g.investment_id);
  return withoutUndefined({
    id: r.id,
    name: r.name,
    targetAmount: r.target_amount,
    initialAmount: r.initial_amount,
    deadline: r.deadline,
    createdAt: r.start_date,
    kind: r.kind,
    icon: r.icon,
    color: r.color,
    cover: opt(r.cover),
    description: r.description,
    fundingMode: r.funding_mode,
    monthlyContribution: opt(r.monthly_contribution),
    linkedInvestmentIds: r.funding_mode === 'linkedInvestments' ? [...(linkedIds ?? [])].sort() : undefined,
    linkedDebtId: opt(r.linked_debt_id),
    milestones: [...r.milestones],
    priority: r.priority,
    status: r.effective_status ?? r.status,
  });
}

export const toGoalContribution = (r: GoalContributionRow): GoalContribution =>
  withoutUndefined({ id: r.id, goalId: r.goal_id, amount: r.amount, date: r.date, note: opt(r.note) });

export const toTransfer = (r: TransferRow): Transfer =>
  withoutUndefined({
    id: r.id,
    fromAccountId: r.from_account_id,
    toAccountId: r.to_account_id,
    amount: r.amount,
    date: r.date,
    note: opt(r.note),
  });

export const toBalanceAdjustment = (r: BalanceAdjustmentRow): BalanceAdjustment =>
  withoutUndefined({ id: r.id, accountId: r.account_id, amount: r.amount, date: r.date, note: opt(r.note) });

export const toInvoicePayment = (r: InvoicePaymentRow): InvoicePayment => ({
  id: r.id,
  cardId: r.card_id,
  accountId: r.account_id,
  invoiceMonth: r.invoice_month,
  amount: r.amount,
  date: r.date,
});

export const toTip = (r: TipRow): Tip =>
  withoutUndefined({ id: r.id, title: r.title, body: r.body, tags: r.tags, triggerStatus: opt(r.trigger_status) });

export const toSettings = (r: ProfileRow): Settings => ({
  theme: r.theme,
  monthStartDay: r.month_start_day,
  timezone: r.timezone,
  reducedMotion: r.reduced_motion,
  mascotEnabled: r.mascot_enabled,
  tipsFrequency: r.tips_frequency,
  displayName: r.display_name,
});

// ---------------------------------------------------------------- gravação

/** Entidade (camelCase) → coluna, só para o que o REST grava direto. */
export const COLUMNS = {
  account: {
    name: 'name',
    type: 'type',
    institution: 'institution',
    initialBalance: 'initial_balance',
    color: 'color',
    icon: 'icon',
    includeInWallet: 'include_in_wallet',
    archived: 'archived',
  },
  card: {
    nickname: 'nickname',
    bank: 'bank',
    brand: 'brand',
    last4: 'last4',
    limit: 'credit_limit',
    closingDay: 'closing_day',
    dueDay: 'due_day',
    texture: 'texture',
  },
  category: {
    name: 'name',
    color: 'color',
    icon: 'icon',
    kind: 'kind',
    description: 'description',
    order: 'position',
    archived: 'archived',
  },
  tag: { name: 'name', color: 'color', categoryId: 'category_id' },
  investment: {
    name: 'name',
    type: 'type',
    institution: 'institution',
    investedAmount: 'invested_amount',
    currentAmount: 'current_amount',
    date: 'date',
    maturity: 'maturity',
    liquidity: 'liquidity',
    goal: 'goal',
    yieldIndex: 'yield_index',
    yieldRate: 'yield_rate',
  },
  settings: {
    theme: 'theme',
    monthStartDay: 'month_start_day',
    timezone: 'timezone',
    reducedMotion: 'reduced_motion',
    mascotEnabled: 'mascot_enabled',
    tipsFrequency: 'tips_frequency',
    displayName: 'display_name',
  },
  debt: {
    name: 'name',
    type: 'type',
    totalAmount: 'total_amount',
    installmentAmount: 'installment_amount',
    installmentsTotal: 'installments_total',
    installmentsPaid: 'installments_paid',
    interestRate: 'interest_rate',
    dueDay: 'due_day',
    categoryId: 'category_id',
  },
  goal: {
    name: 'name',
    targetAmount: 'target_amount',
    initialAmount: 'initial_amount',
    deadline: 'deadline',
    createdAt: 'start_date',
    kind: 'kind',
    icon: 'icon',
    color: 'color',
    cover: 'cover',
    description: 'description',
    fundingMode: 'funding_mode',
    monthlyContribution: 'monthly_contribution',
    linkedInvestmentIds: 'linked_investment_ids',
    linkedDebtId: 'linked_debt_id',
    milestones: 'milestones',
    priority: 'priority',
    status: 'status',
  },
} as const satisfies Record<string, Record<string, string>>;
