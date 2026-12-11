/**
 * Projeção do saldo, gastos por categoria e agenda de vencimentos (PLANEJAMENTO §4.1 e §4.6).
 *
 * Projeção: parte da carteira de hoje e acumula, mês a mês a partir do mês atual:
 * - o que já está lançado e ainda não foi pago/recebido (fixas, parcelas de dívidas, receitas previstas),
 *   inclusive contas atrasadas de meses anteriores, que entram no mês atual;
 * - faturas de cartão não pagas, no mês do vencimento (parcelas futuras incluídas);
 * - recorrências (`recurrence`) repetidas depois do último lançamento da série;
 * - parcelas de dívidas depois da última lançada, até a última parcela;
 * - média dos gastos variáveis dos 3 meses anteriores (no mês atual, só a fração de dias que falta);
 * - aportes mensais previstos das metas `monthly` ativas, até o mês do prazo;
 * - cenário opcional (simulador): corte % por categoria nos variáveis, renda extra e aporte extra mensais.
 */
import type {
  AppData,
  Card,
  Cents,
  Debt,
  Goal,
  IsoDate,
  Transaction,
  TransactionStatus,
  YearMonth,
} from '@/types/entities';

import { walletTotal } from './balances';
import {
  addDaysISO,
  addMonthsToMonth,
  daysInMonth,
  differenceInCalendarMonths,
  differenceInDays,
  monthOf,
} from './dates';
import { dueDateOf, findInvoicePayment, invoiceMonthOfTransaction, isCreditTransaction } from './invoices';

export interface ProjectionScenario {
  /** Corte em % (0 a 100) nos gastos variáveis de cada categoria (`categoryId` → %). */
  cortePorCategoria?: Record<string, number> | undefined;
  rendaExtraMensal?: Cents | undefined;
  aporteExtraMensal?: Cents | undefined;
}

export interface ProjectionPoint {
  month: YearMonth;
  income: Cents;
  expenses: Cents;
  /** Saldo acumulado no fim do mês (carteira de hoje + entradas − saídas até aqui). */
  balance: Cents;
}

export interface ProjectionResult {
  points: ProjectionPoint[];
  /** Primeiro mês com saldo acumulado negativo (`null` se nenhum). */
  firstNegativeMonth: YearMonth | null;
}

export type ProjectionData = Pick<
  AppData,
  'accounts' | 'transactions' | 'transfers' | 'balanceAdjustments' | 'invoicePayments' | 'cards'
> & { debts: readonly Debt[]; goals: readonly Goal[] };

/** Quantos meses anteriores formam a média dos variáveis. */
export const VARIABLE_AVERAGE_MONTHS = 3;

type CardMap = ReadonlyMap<string, Card>;

/**
 * Média mensal dos gastos variáveis por categoria nos `months` meses ANTERIORES a `beforeMonth`.
 * Compras parceladas ficam de fora: as parcelas delas já estão nas faturas futuras.
 */
export function variableAverageByCategory(
  transactions: readonly Transaction[],
  beforeMonth: YearMonth,
  months = VARIABLE_AVERAGE_MONTHS,
): Map<string, Cents> {
  const from = addMonthsToMonth(beforeMonth, -months);
  const sums = new Map<string, Cents>();
  for (const tx of transactions) {
    if (tx.kind !== 'variable' || (tx.installment?.total ?? 1) > 1) continue;
    const m = monthOf(tx.date);
    if (m < from || m >= beforeMonth) continue;
    sums.set(tx.categoryId, (sums.get(tx.categoryId) ?? 0) + tx.amount);
  }
  return new Map([...sums].map(([id, sum]) => [id, Math.round(sum / months)]));
}

/** Mês em que a despesa pesa no caixa: crédito no vencimento da fatura, o resto na data do lançamento. */
function cashMonth(tx: Transaction, cards: CardMap): YearMonth | null {
  if (!isCreditTransaction(tx)) return monthOf(tx.date);
  const card = cards.get(tx.cardId ?? '');
  return card ? monthOf(dueDateOf(card, invoiceMonthOfTransaction(tx, card))) : null;
}

/**
 * Despesas por categoria em cada mês de `months`, pela mesma regra do resumo do mês (crédito entra no mês
 * do vencimento da fatura). A soma das categorias de um mês bate com as despesas do `monthSummary`.
 */
export function expenseTotalsByCategory(
  data: Pick<AppData, 'transactions' | 'cards'>,
  months: readonly YearMonth[],
): Map<string, Cents[]> {
  const index = new Map(months.map((m, i) => [m, i]));
  const cards = new Map(data.cards.map((c) => [c.id, c]));
  const totals = new Map<string, Cents[]>();
  for (const tx of data.transactions) {
    if (tx.kind === 'income') continue;
    const m = cashMonth(tx, cards);
    const i = m === null ? undefined : index.get(m);
    if (i === undefined) continue;
    const row = totals.get(tx.categoryId) ?? months.map(() => 0);
    row[i] = (row[i] ?? 0) + tx.amount;
    totals.set(tx.categoryId, row);
  }
  return totals;
}

export function projectBalance(
  data: ProjectionData,
  options: { today: IsoDate; months: number; scenario?: ProjectionScenario | undefined },
): ProjectionResult {
  const { today, scenario } = options;
  const startMonth = monthOf(today);
  const count = Math.max(1, Math.trunc(options.months));
  const months = Array.from({ length: count }, (_, i) => addMonthsToMonth(startMonth, i));
  const lastMonth = months[months.length - 1] ?? startMonth;
  const cards: CardMap = new Map(data.cards.map((c) => [c.id, c]));

  const income = new Map<YearMonth, Cents>();
  const expenses = new Map<YearMonth, Cents>();
  const add = (map: Map<YearMonth, Cents>, m: YearMonth, value: Cents) => {
    if (m > lastMonth || value === 0) return;
    const key = m < startMonth ? startMonth : m;
    map.set(key, (map.get(key) ?? 0) + value);
  };

  // 1. Lançados e não pagos fora do crédito. Despesa atrasada ainda vai sair: entra no mês atual.
  for (const tx of data.transactions) {
    if (tx.status === 'paid' || isCreditTransaction(tx)) continue;
    const m = monthOf(tx.date);
    if (tx.kind === 'income') {
      if (m >= startMonth) add(income, m, tx.amount);
    } else {
      add(expenses, m, tx.amount);
    }
  }

  // 2. Faturas não pagas, no mês do vencimento.
  const invoices = new Map<string, { card: Card; month: YearMonth; total: Cents }>();
  for (const tx of data.transactions) {
    if (!isCreditTransaction(tx)) continue;
    const card = cards.get(tx.cardId ?? '');
    if (!card) continue;
    const month = invoiceMonthOfTransaction(tx, card);
    const key = `${card.id}|${month}`;
    const entry = invoices.get(key) ?? { card, month, total: 0 };
    entry.total += tx.amount;
    invoices.set(key, entry);
  }
  for (const { card, month, total } of invoices.values()) {
    if (findInvoicePayment(card.id, month, data.invoicePayments)) continue;
    add(expenses, monthOf(dueDateOf(card, month)), total);
  }

  // 3. Recorrências: repete o último valor da série nos meses depois do último lançamento.
  const series = new Map<string, Transaction>();
  for (const tx of data.transactions) {
    if (!tx.recurrence || tx.debtId !== undefined) continue;
    const key = `${tx.kind}|${tx.categoryId}|${tx.description.trim().toLowerCase()}`;
    const latest = series.get(key);
    if (!latest || tx.date > latest.date) series.set(key, tx);
  }
  for (const tx of series.values()) {
    const last = monthOf(tx.date);
    // Série sem lançamento desde antes do mês passado: parou.
    if (last < addMonthsToMonth(startMonth, -1)) continue;
    const end = tx.recurrence?.endDate === undefined ? null : monthOf(tx.recurrence.endDate);
    for (const m of months) {
      if (m <= last || (end !== null && m > end)) continue;
      if (tx.recurrence?.frequency === 'yearly' && differenceInCalendarMonths(m, last) % 12 !== 0) continue;
      add(tx.kind === 'income' ? income : expenses, m, tx.amount);
    }
  }

  // 4. Dívidas: parcelas depois da última lançada.
  for (const debt of data.debts) {
    const txs = data.transactions.filter((t) => t.debtId === debt.id);
    const lastTx = txs.reduce<Transaction | undefined>((best, t) => {
      if (!best) return t;
      const diff = (t.installment?.n ?? 0) - (best.installment?.n ?? 0);
      return (diff !== 0 ? diff > 0 : t.date > best.date) ? t : best;
    }, undefined);
    if (debt.type === 'recurring') {
      const after = lastTx ? monthOf(lastTx.date) : addMonthsToMonth(startMonth, -1);
      for (const m of months) if (m > after) add(expenses, m, debt.installmentAmount);
      continue;
    }
    if (!lastTx) {
      const remaining = Math.max(0, debt.installmentsTotal - debt.installmentsPaid);
      months.slice(0, remaining).forEach((m) => {
        add(expenses, m, debt.installmentAmount);
      });
      continue;
    }
    const lastN = lastTx.installment?.n ?? debt.installmentsPaid;
    const after = monthOf(lastTx.date);
    for (const m of months) {
      const k = differenceInCalendarMonths(m, after);
      if (k > 0 && lastN + k <= debt.installmentsTotal) add(expenses, m, debt.installmentAmount);
    }
  }

  // 5. Variáveis pela média (com o corte do cenário); no mês atual, só os dias que faltam.
  const cut = scenario?.cortePorCategoria ?? {};
  let variableMonthly = 0;
  for (const [categoryId, avg] of variableAverageByCategory(data.transactions, startMonth)) {
    const percent = Math.min(Math.max(cut[categoryId] ?? 0, 0), 100);
    variableMonthly += Math.round((avg * (100 - percent)) / 100);
  }
  const dim = daysInMonth(startMonth);
  const daysLeft = dim - Number(today.slice(8, 10));
  for (const m of months) {
    add(expenses, m, m === startMonth ? Math.round((variableMonthly * daysLeft) / dim) : variableMonthly);
  }

  // 6. Aportes mensais previstos das metas.
  for (const goal of data.goals) {
    if (goal.status !== 'active' || goal.fundingMode !== 'monthly' || !goal.monthlyContribution) continue;
    const end = monthOf(goal.deadline);
    for (const m of months) if (m <= end) add(expenses, m, goal.monthlyContribution);
  }

  // 7. Cenário: renda e aporte extras todo mês.
  for (const m of months) {
    add(income, m, scenario?.rendaExtraMensal ?? 0);
    add(expenses, m, scenario?.aporteExtraMensal ?? 0);
  }

  let balance = walletTotal(data.accounts, data);
  let firstNegativeMonth: YearMonth | null = null;
  const points = months.map((month): ProjectionPoint => {
    const inc = income.get(month) ?? 0;
    const exp = expenses.get(month) ?? 0;
    balance += inc - exp;
    if (balance < 0 && firstNegativeMonth === null) firstNegativeMonth = month;
    return { month, income: inc, expenses: exp, balance };
  });
  return { points, firstNegativeMonth };
}

// ------------------------------------------------------------ vencimentos

export interface UpcomingBill {
  /** Id do lançamento ou `fatura:<cartão>:<mês>`. */
  id: string;
  kind: 'bill' | 'invoice';
  description: string;
  dueDate: IsoDate;
  amount: Cents;
  status: Extract<TransactionStatus, 'overdue'> | 'today' | 'upcoming';
  /** Dias até o vencimento (negativo se atrasado). */
  daysUntil: number;
  categoryId?: string | undefined;
  cardId?: string | undefined;
}

/**
 * Contas e faturas a pagar: todas as atrasadas e as que vencem de hoje até `days` dias, por data.
 * Receitas e compras no crédito (que entram pela fatura) ficam de fora.
 */
export function upcomingBills(
  data: Pick<AppData, 'transactions' | 'cards' | 'invoicePayments'>,
  today: IsoDate,
  days = 15,
): UpcomingBill[] {
  const limit = addDaysISO(today, days);
  const statusOf = (due: IsoDate): UpcomingBill['status'] =>
    due < today ? 'overdue' : due === today ? 'today' : 'upcoming';
  const bills: UpcomingBill[] = [];

  for (const tx of data.transactions) {
    if (tx.kind === 'income' || tx.status === 'paid' || isCreditTransaction(tx) || tx.date > limit) continue;
    bills.push({
      id: tx.id,
      kind: 'bill',
      description: tx.description,
      dueDate: tx.date,
      amount: tx.amount,
      status: statusOf(tx.date),
      daysUntil: differenceInDays(tx.date, today),
      categoryId: tx.categoryId,
    });
  }

  const cards = new Map(data.cards.map((c) => [c.id, c]));
  const totals = new Map<string, Cents>();
  for (const tx of data.transactions) {
    const card = isCreditTransaction(tx) ? cards.get(tx.cardId ?? '') : undefined;
    if (!card) continue;
    const key = `${card.id}|${invoiceMonthOfTransaction(tx, card)}`;
    totals.set(key, (totals.get(key) ?? 0) + tx.amount);
  }
  for (const [key, total] of totals) {
    const [cardId = '', month = ''] = key.split('|');
    const card = cards.get(cardId);
    if (!card || total <= 0 || findInvoicePayment(cardId, month, data.invoicePayments)) continue;
    const due = dueDateOf(card, month);
    if (due > limit) continue;
    bills.push({
      id: `fatura:${cardId}:${month}`,
      kind: 'invoice',
      description: `Fatura ${card.nickname}`,
      dueDate: due,
      amount: total,
      status: statusOf(due),
      daysUntil: differenceInDays(due, today),
      cardId,
    });
  }

  return bills.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.amount - a.amount);
}
