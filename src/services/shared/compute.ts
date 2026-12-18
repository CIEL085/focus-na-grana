/**
 * Cálculos puros dos serviços, em cima de um retrato dos dados (`AppData`) e de um "hoje" recebido por parâmetro.
 * Usados pelo mock (retrato = estado salvo no navegador) e pela implementação Supabase (retrato = `loadSnapshot`),
 * para os dois darem exatamente o mesmo resultado. Nada aqui lê relógio nem faz I/O.
 */
import { z } from 'zod';

import {
  effectiveStatus,
  leftoverStatus,
  monthSummary,
  netWorth,
  projectedLeftover,
  walletTotal,
} from '@/lib/balances';
import { addMonthsToMonth, differenceInCalendarMonths, financialMonthOf } from '@/lib/dates';
import {
  goalCurrentAmount,
  goalProgress,
  goalStatus,
  goalTargetAmount,
  milestonesReached,
  monthlyNeeded,
} from '@/lib/goals';
import {
  cardUsedLimit,
  closingDateOf,
  currentInvoiceMonth,
  dueDateOf,
  findInvoicePayment,
  invoiceMonthOfTransaction,
  invoiceStatus,
  invoiceTotal,
  invoiceTransactions,
  isCreditTransaction,
} from '@/lib/invoices';
import { expenseTotalsByCategory, projectBalance, type ProjectionScenario } from '@/lib/projection';
import type { AppData, Card, Goal, IsoDate, Transaction, TransactionStatus, YearMonth } from '@/types/entities';

import type {
  CardUsage,
  CashFlowPoint,
  CategorySpending,
  CategorySpendingReport,
  GoalProgress,
  Invoice,
  MonthOverview,
  TransactionFilters,
} from '../types';

// ------------------------------------------------------------ lançamentos

/**
 * Lançamento como o app deve ver. Fora do crédito, pendente com data passada vira `overdue`.
 * No crédito o atraso é o da FATURA (venceu e não foi paga), não o da data da compra.
 */
export function viewTransaction(
  state: Pick<AppData, 'cards' | 'invoicePayments'>,
  tx: Transaction,
  today: IsoDate,
): Transaction {
  let status: TransactionStatus;
  if (isCreditTransaction(tx)) {
    if (tx.status === 'paid') status = 'paid';
    else {
      const card = state.cards.find((c) => c.id === tx.cardId);
      if (!card) status = 'pending';
      else {
        const month = invoiceMonthOfTransaction(tx, card);
        if (findInvoicePayment(card.id, month, state.invoicePayments)) status = 'pending';
        else status = today > dueDateOf(card, month) ? 'overdue' : 'pending';
      }
    }
  } else {
    status = effectiveStatus(tx, today);
  }
  return status === tx.status ? tx : { ...tx, status };
}

const asArray = <T>(value: T | readonly T[] | undefined): readonly T[] | undefined =>
  value === undefined ? undefined : Array.isArray(value) ? (value as readonly T[]) : [value as T];

/** Minúsculas e sem acento, para busca. */
const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function matches(
  tx: Transaction,
  filters: TransactionFilters,
  tagNames: ReadonlyMap<string, string>,
  startDay: number,
): boolean {
  const { month, from, to, minAmount, maxAmount } = filters;
  // `month` é o mês financeiro (Configurações → início do mês)
  if (month !== undefined && financialMonthOf(tx.date, startDay) !== month) return false;
  if (from !== undefined && tx.date < from) return false;
  if (to !== undefined && tx.date > to) return false;
  if (minAmount !== undefined && tx.amount < minAmount) return false;
  if (maxAmount !== undefined && tx.amount > maxAmount) return false;
  if (
    filters.categoryIds !== undefined &&
    filters.categoryIds.length > 0 &&
    !filters.categoryIds.includes(tx.categoryId)
  )
    return false;
  if (filters.tagIds !== undefined && filters.tagIds.length > 0 && !filters.tagIds.some((id) => tx.tagIds.includes(id)))
    return false;
  if (filters.cardId !== undefined && tx.cardId !== filters.cardId) return false;
  if (filters.accountId !== undefined && tx.accountId !== filters.accountId) return false;
  if (filters.purchaseId !== undefined && tx.purchaseId !== filters.purchaseId) return false;
  if (filters.debtId !== undefined && tx.debtId !== filters.debtId) return false;
  const kinds = asArray(filters.kind);
  if (kinds && !kinds.includes(tx.kind)) return false;
  const statuses = asArray(filters.status);
  if (statuses && !statuses.includes(tx.status)) return false;
  const methods = asArray(filters.paymentMethod);
  if (methods && !methods.includes(tx.paymentMethod)) return false;
  const text = filters.text === undefined ? '' : normalize(filters.text.trim());
  if (text !== '') {
    const haystack = normalize([tx.description, ...tx.tagIds.map((id) => tagNames.get(id) ?? '')].join(' '));
    if (!haystack.includes(text)) return false;
  }
  return true;
}

/** `transactions.list`: status efetivo, filtros combinados e os mais recentes primeiro. */
export function listTransactions(state: AppData, filters: TransactionFilters, today: IsoDate): Transaction[] {
  const tagNames = new Map(state.tags.map((t) => [t.id, t.name]));
  return state.transactions
    .map((t) => viewTransaction(state, t, today))
    .filter((tx) => matches(tx, filters, tagNames, state.settings.monthStartDay))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

// ----------------------------------------------------------------- cartões

export function buildInvoice(state: AppData, card: Card, month: YearMonth, today: IsoDate): Invoice {
  const transactions = invoiceTransactions(card, month, state.transactions).sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
  );
  const payment = findInvoicePayment(card.id, month, state.invoicePayments);
  const total = invoiceTotal(card, month, state.transactions);
  return {
    cardId: card.id,
    month,
    closingDate: closingDateOf(card, month),
    dueDate: dueDateOf(card, month),
    status: invoiceStatus(card, month, state.invoicePayments, today, total),
    total,
    transactions,
    payment,
  };
}

/** Faturas com lançamentos (inclui as futuras com parcelas), da mais antiga para a mais nova. */
export function listInvoices(state: AppData, card: Card, today: IsoDate): Invoice[] {
  const months = new Set<YearMonth>();
  for (const tx of state.transactions) {
    if (tx.cardId === card.id && isCreditTransaction(tx)) months.add(invoiceMonthOfTransaction(tx, card));
  }
  return [...months].sort().map((month) => buildInvoice(state, card, month, today));
}

export function cardUsage(state: AppData, card: Card, today: IsoDate): CardUsage {
  const used = cardUsedLimit(card, state.transactions, state.invoicePayments, today);
  return {
    card,
    used,
    available: card.limit - used,
    usedRatio: card.limit > 0 ? used / card.limit : 0,
    currentInvoiceMonth: currentInvoiceMonth(card, state.transactions, state.invoicePayments, today),
  };
}

// ------------------------------------------------------------------- metas

/**
 * Status que o app mostra: meta ativa/concluída segue o progresso (atingiu o alvo = concluída; senão ativa);
 * pausada e arquivada são decisão da pessoa e não mudam sozinhas. Usado em get, list e nas transições,
 * para todos concordarem.
 */
export function withEffectiveStatus(goal: Goal, pace: GoalProgress['pace']): Goal {
  if (goal.status !== 'active' && goal.status !== 'done') return goal;
  const status = pace === 'done' ? 'done' : 'active';
  return status === goal.status ? goal : { ...goal, status };
}

export function goalProgressOf(state: AppData, goal: Goal, today: IsoDate): GoalProgress {
  const ctx = { contributions: state.goalContributions, investments: state.investments, debts: state.debts };
  const current = goalCurrentAmount(goal, ctx);
  const target = goalTargetAmount(goal, state.debts);
  const pace = goalStatus(goal, current, target, today);
  const lastContributionDate = state.goalContributions
    .filter((c) => c.goalId === goal.id)
    .reduce<IsoDate | undefined>((last, c) => (last === undefined || c.date > last ? c.date : last), undefined);
  return {
    goal: withEffectiveStatus(goal, pace),
    current,
    target,
    progress: goalProgress(current, target),
    monthlyNeeded: monthlyNeeded(goal, current, target, today),
    pace,
    milestonesReached: milestonesReached(goal.milestones, current, target),
    ...(lastContributionDate !== undefined && { lastContributionDate }),
  };
}

export const effectiveGoal = (state: AppData, goal: Goal, today: IsoDate): Goal =>
  goalProgressOf(state, goal, today).goal;

// ------------------------------------------------------------- relatórios

const percent = z.number().min(0, { error: 'Corte entre 0 e 100%.' }).max(100, { error: 'Corte entre 0 e 100%.' });
const extraCents = z
  .int({ error: 'Informe o valor em centavos (número inteiro).' })
  .min(0, { error: 'O valor não pode ser negativo.' });
/** O cenário vem da tela: corte NaN ou valor fracionado estragaria todos os saldos da projeção. */
export const projectionScenarioSchema = z.object({
  cortePorCategoria: z.record(z.string(), percent).optional(),
  rendaExtraMensal: extraCents.optional(),
  aporteExtraMensal: extraCents.optional(),
});

/** Até quantos meses à frente a projeção vai (o resumo de meses além disso fica sem sobra). */
export const MAX_PROJECTION_MONTHS = 60;

export function monthOverview(state: AppData, month: YearMonth, today: IsoDate): MonthOverview {
  const startDay = state.settings.monthStartDay;
  const summary = monthSummary(month, state, today, startDay);
  const wallet = walletTotal(state.accounts, state);
  // Mês passado não tem sobra a prever; mês futuro parte da carteira projetada no fim do mês anterior.
  const ahead = differenceInCalendarMonths(month, financialMonthOf(today, startDay));
  const monthWallet =
    ahead === 0
      ? wallet
      : ahead < 0 || ahead > MAX_PROJECTION_MONTHS
        ? null
        : (projectBalance(state, { today, months: ahead, startDay }).points[ahead - 1]?.balance ?? null);
  const leftover = monthWallet === null ? null : projectedLeftover(monthWallet, summary);
  return {
    ...summary,
    wallet,
    monthWallet,
    leftover,
    leftoverStatus: leftover === null ? null : leftoverStatus(leftover, summary.expenses.total),
    netWorth: netWorth(state, today),
  };
}

const clampMonths = (months: number): number => Math.max(1, Math.min(60, Math.trunc(months)));

export function cashFlow(state: AppData, endMonth: YearMonth, months: number, today: IsoDate): CashFlowPoint[] {
  const count = clampMonths(months);
  return Array.from({ length: count }, (_, i): CashFlowPoint => {
    const month = addMonthsToMonth(endMonth, i - (count - 1));
    const summary = monthSummary(month, state, today, state.settings.monthStartDay);
    return { month, income: summary.income.total, expenses: summary.expenses.total, balance: summary.balance };
  });
}

export function projection(state: AppData, months: number, scenario: ProjectionScenario | undefined, today: IsoDate) {
  return projectBalance(state, {
    today,
    startDay: state.settings.monthStartDay,
    months: Math.min(MAX_PROJECTION_MONTHS, months),
    scenario,
  });
}

export function categorySpending(state: AppData, endMonth: YearMonth, months: number): CategorySpendingReport {
  const count = clampMonths(months);
  const list = Array.from({ length: count }, (_, i) => addMonthsToMonth(endMonth, i - (count - 1)));
  const byId = new Map(state.categories.map((c) => [c.id, c]));
  const categories = [...expenseTotalsByCategory(state, list, state.settings.monthStartDay)]
    .map(([categoryId, totals]): CategorySpending => {
      const category = byId.get(categoryId);
      return {
        categoryId,
        name: category?.name ?? 'Sem categoria',
        color: category?.color ?? 'var(--text-muted)',
        totals,
      };
    })
    .sort((a, b) => (b.totals.at(-1) ?? 0) - (a.totals.at(-1) ?? 0) || a.name.localeCompare(b.name, 'pt-BR'));
  return { months: list, categories };
}
