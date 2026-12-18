/**
 * Projeção do saldo, gastos por categoria e agenda de vencimentos (PLANEJAMENTO §4.1 e §4.6).
 *
 * Projeção: parte da carteira de hoje e acumula, mês a mês a partir do mês atual:
 * - o que já está lançado e ainda não foi pago/recebido (fixas, parcelas de dívidas, receitas previstas),
 *   inclusive contas atrasadas de meses anteriores, que entram no mês atual;
 * - faturas de cartão não pagas, no mês do vencimento (parcelas futuras incluídas);
 * - recorrências (`recurrence`) repetidas depois do último lançamento da série (no crédito, no vencimento da fatura);
 * - parcelas de dívidas depois da última lançada, até a última parcela;
 * - média dos gastos variáveis dos 3 meses anteriores (no mês atual, só a fração de dias que falta); a parte
 *   do crédito entra no vencimento da fatura em que cada dia cairia;
 * - aportes mensais previstos das metas `monthly` ativas, até o mês do prazo e só até completar o alvo;
 * - cenário opcional (simulador): corte % por categoria nos variáveis, renda extra e aporte extra mensais.
 * Lançamentos de contas fora da carteira não entram (a projeção parte da carteira).
 *
 * Mês financeiro: com `startDay` (`Settings.monthStartDay`) diferente de 1, cada ponto da projeção é um mês financeiro
 * (ver `financialMonthOf`): o ponto "2026-12" com início no dia 5 cobre 05/12 a 04/01, e o primeiro ponto é o mês
 * financeiro em que `today` cai. Com `startDay` 1 nada muda.
 */
import type {
  Account,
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
  dateInFinancialMonth,
  daysInFinancialMonth,
  differenceInCalendarMonths,
  differenceInDays,
  financialMonthEnd,
  financialMonthOf,
  financialMonthStart,
} from './dates';
import { goalCurrentAmount } from './goals';
import {
  dueDateOf,
  findInvoicePayment,
  invoiceMonthForCard,
  invoiceMonthOfTransaction,
  isCreditTransaction,
} from './invoices';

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
  'accounts' | 'transactions' | 'transfers' | 'balanceAdjustments' | 'invoicePayments' | 'cards' | 'goalContributions'
> & { debts: readonly Debt[]; goals: readonly Goal[] };

/** Quantos meses anteriores formam a média dos variáveis. */
export const VARIABLE_AVERAGE_MONTHS = 3;

type CardMap = ReadonlyMap<string, Card>;

/**
 * Lançamentos que mexem na carteira: no crédito (sem conta) ou em conta incluída na carteira e não arquivada.
 * Mesmo critério da carteira inicial: o que entra ou sai de conta fora dela não muda a carteira.
 */
export function movesWallet(accounts: readonly Account[]): (tx: Transaction) => boolean {
  const ids = new Set(accounts.filter((a) => a.includeInWallet && !a.archived).map((a) => a.id));
  return (tx) => tx.accountId === undefined || ids.has(tx.accountId);
}

/**
 * Média mensal dos gastos variáveis por categoria nos `months` meses ANTERIORES a `beforeMonth`.
 * Compras parceladas ficam de fora (as parcelas já estão nas faturas futuras), e as recorrentes também
 * (a série já as projeta).
 */
export function variableAverageByCategory(
  transactions: readonly Transaction[],
  beforeMonth: YearMonth,
  months = VARIABLE_AVERAGE_MONTHS,
  startDay = 1,
): Map<string, Cents> {
  return variableAverage(transactions, beforeMonth, months, (tx) => tx.categoryId, startDay);
}

function variableAverage(
  transactions: readonly Transaction[],
  beforeMonth: YearMonth,
  months: number,
  keyOf: (tx: Transaction) => string,
  startDay: number,
): Map<string, Cents> {
  const from = addMonthsToMonth(beforeMonth, -months);
  const sums = new Map<string, Cents>();
  for (const tx of transactions) {
    if (tx.kind !== 'variable' || (tx.installment?.total ?? 1) > 1 || tx.recurrence) continue;
    const m = financialMonthOf(tx.date, startDay);
    if (m < from || m >= beforeMonth) continue;
    const key = keyOf(tx);
    sums.set(key, (sums.get(key) ?? 0) + tx.amount);
  }
  return new Map([...sums].map(([key, sum]) => [key, Math.round(sum / months)]));
}

/** Mês do vencimento da fatura em que cai uma compra feita em `date` no cartão. */
const creditDueMonth = (card: Card, date: IsoDate, startDay: number): YearMonth =>
  financialMonthOf(dueDateOf(card, invoiceMonthForCard(date, card)), startDay);

/** Mês em que a despesa pesa no caixa: crédito no vencimento da fatura, o resto na data do lançamento. */
function cashMonth(tx: Transaction, cards: CardMap, startDay: number): YearMonth | null {
  if (!isCreditTransaction(tx)) return financialMonthOf(tx.date, startDay);
  const card = cards.get(tx.cardId ?? '');
  return card ? financialMonthOf(dueDateOf(card, invoiceMonthOfTransaction(tx, card)), startDay) : null;
}

/**
 * Despesas por categoria em cada mês de `months`, pela mesma regra do resumo do mês (crédito entra no mês
 * do vencimento da fatura). A soma das categorias de um mês bate com as despesas do `monthSummary`.
 */
export function expenseTotalsByCategory(
  data: Pick<AppData, 'transactions' | 'cards'>,
  months: readonly YearMonth[],
  startDay = 1,
): Map<string, Cents[]> {
  const index = new Map(months.map((m, i) => [m, i]));
  const cards = new Map(data.cards.map((c) => [c.id, c]));
  const totals = new Map<string, Cents[]>();
  for (const tx of data.transactions) {
    if (tx.kind === 'income') continue;
    const m = cashMonth(tx, cards, startDay);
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
  options: { today: IsoDate; months: number; scenario?: ProjectionScenario | undefined; startDay?: number | undefined },
): ProjectionResult {
  const { today, scenario } = options;
  const startDay = options.startDay ?? 1;
  const monthOfDate = (iso: IsoDate): YearMonth => financialMonthOf(iso, startDay);
  const startMonth = monthOfDate(today);
  const count = Math.max(1, Math.trunc(options.months));
  const months = Array.from({ length: count }, (_, i) => addMonthsToMonth(startMonth, i));
  const lastMonth = months[months.length - 1] ?? startMonth;
  const cards: CardMap = new Map(data.cards.map((c) => [c.id, c]));
  const inWallet = movesWallet(data.accounts);
  const outsideWallet = (tx: Transaction) => !inWallet(tx);

  const income = new Map<YearMonth, Cents>();
  const expenses = new Map<YearMonth, Cents>();
  const add = (map: Map<YearMonth, Cents>, m: YearMonth, value: Cents) => {
    if (m > lastMonth || value === 0) return;
    const key = m < startMonth ? startMonth : m;
    map.set(key, (map.get(key) ?? 0) + value);
  };

  // 1. Lançados e não pagos fora do crédito. Despesa atrasada ainda vai sair: entra no mês atual.
  for (const tx of data.transactions) {
    if (tx.status === 'paid' || isCreditTransaction(tx) || outsideWallet(tx)) continue;
    const m = monthOfDate(tx.date);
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
    add(expenses, monthOfDate(dueDateOf(card, month)), total);
  }

  // 3. Recorrências: repete os lançamentos do último mês da série nos meses seguintes. Dois lançamentos com o
  //    mesmo nome no mesmo mês são séries distintas; com um só por mês vale o valor mais recente (conta de luz).
  const series = new Map<string, Transaction[]>();
  for (const tx of data.transactions) {
    if (!tx.recurrence || tx.debtId !== undefined || outsideWallet(tx)) continue;
    const key = `${tx.kind}|${tx.categoryId}|${tx.description.trim().toLowerCase()}`;
    const latest = series.get(key);
    const latestMonth = latest?.[0] ? monthOfDate(latest[0].date) : '';
    if (!latest || monthOfDate(tx.date) > latestMonth) series.set(key, [tx]);
    else if (monthOfDate(tx.date) === latestMonth) latest.push(tx);
  }
  for (const tx of [...series.values()].flat()) {
    const last = monthOfDate(tx.date);
    const yearly = tx.recurrence?.frequency === 'yearly';
    // Série sem lançamento há mais de um ciclo (desde antes do mês passado; na anual, do ano passado): parou.
    if (last < addMonthsToMonth(startMonth, yearly ? -12 : -1)) continue;
    const day = Number(tx.date.slice(8, 10));
    const card = isCreditTransaction(tx) ? cards.get(tx.cardId ?? '') : undefined;
    for (const m of months) {
      const k = differenceInCalendarMonths(m, last);
      if (k <= 0 || (yearly && k % 12 !== 0)) continue;
      const date = dateInFinancialMonth(m, day, startDay);
      if (tx.recurrence?.endDate !== undefined && date > tx.recurrence.endDate) continue;
      if (card) add(expenses, creditDueMonth(card, date, startDay), tx.amount);
      else if (!isCreditTransaction(tx)) add(tx.kind === 'income' ? income : expenses, m, tx.amount);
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
      const after = lastTx ? monthOfDate(lastTx.date) : addMonthsToMonth(startMonth, -1);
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
    const after = monthOfDate(lastTx.date);
    for (const m of months) {
      const k = differenceInCalendarMonths(m, after);
      if (k > 0 && lastN + k <= debt.installmentsTotal) add(expenses, m, debt.installmentAmount);
    }
  }

  // 5. Variáveis pela média (com o corte do cenário); no mês atual, só os dias que faltam. A média é separada
  //    por cartão: o gasto de cada dia no crédito entra no vencimento da fatura em que esse dia cairia.
  const cut = scenario?.cortePorCategoria ?? {};
  let variableMonthly = 0;
  const creditMonthly = new Map<Card, Cents>();
  const averages = variableAverage(
    data.transactions.filter((t) => !outsideWallet(t)),
    startMonth,
    VARIABLE_AVERAGE_MONTHS,
    (t) => `${t.categoryId}|${isCreditTransaction(t) ? (t.cardId ?? '') : ''}`,
    startDay,
  );
  for (const [key, avg] of averages) {
    const [categoryId = '', cardId = ''] = key.split('|');
    const percent = Math.min(Math.max(cut[categoryId] ?? 0, 0), 100);
    const value = Math.round((avg * (100 - percent)) / 100);
    const card = cards.get(cardId);
    if (card) creditMonthly.set(card, (creditMonthly.get(card) ?? 0) + value);
    else variableMonthly += value;
  }
  const tomorrow = addDaysISO(today, 1);
  for (const m of months) {
    const first = m === startMonth ? tomorrow : financialMonthStart(m, startDay);
    const last = financialMonthEnd(m, startDay);
    const dim = daysInFinancialMonth(m, startDay);
    const remaining = Math.max(0, differenceInDays(last, first) + 1);
    add(expenses, m, Math.round((variableMonthly * remaining) / dim));
    for (const [card, monthly] of creditMonthly) {
      const daysByDue = new Map<YearMonth, number>();
      for (let date = first; date <= last; date = addDaysISO(date, 1)) {
        const due = creditDueMonth(card, date, startDay);
        daysByDue.set(due, (daysByDue.get(due) ?? 0) + 1);
      }
      for (const [due, n] of daysByDue) add(expenses, due, Math.round((monthly * n) / dim));
    }
  }

  // 6. Aportes mensais previstos das metas, até o prazo e só o que falta para o alvo.
  const goalContext = { contributions: data.goalContributions, investments: [], debts: data.debts };
  for (const goal of data.goals) {
    if (goal.status !== 'active' || goal.fundingMode !== 'monthly' || !goal.monthlyContribution) continue;
    let missing = goal.targetAmount - goalCurrentAmount(goal, goalContext);
    const end = monthOfDate(goal.deadline);
    // O aporte deste mês já registrado está no saldo das contas: não sai de novo.
    const paidNow = data.goalContributions.some((c) => c.goalId === goal.id && monthOfDate(c.date) === startMonth);
    for (const m of months) {
      if (m > end || missing <= 0) break;
      if (m === startMonth && paidNow) continue;
      const value = Math.min(goal.monthlyContribution, missing);
      add(expenses, m, value);
      missing -= value;
    }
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
