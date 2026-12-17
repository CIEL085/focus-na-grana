/**
 * Saldos, resumo do mês, sobra prevista e patrimônio (docs/CONTRATOS.md).
 *
 * - Saldo da conta = `initialBalance` + entradas pagas na conta + transferências recebidas + ajustes
 *   − saídas pagas pela conta (débito, pix, dinheiro, pagamento de fatura, transferências enviadas).
 *   Compra no crédito NÃO sai da conta: sai quando a fatura é paga (`InvoicePayment`).
 * - Carteira = soma dos saldos das contas com `includeInWallet` e não arquivadas.
 * - Sobra prevista = carteira − despesas A PAGAR do mês (fixas + variáveis fora do crédito + faturas
 *   que vencem no mês). Verde se ≥ 10% das despesas do mês; amarelo se entre 0 e 10%; vermelho se negativa.
 * - Patrimônio = carteira + valor atual dos investimentos − saldo devedor das dívidas − faturas de cartão em
 *   aberto (não pagas).
 * - Mês financeiro (`monthStartDay`, ver `financialMonthOf`): o resumo agrupa os lançamentos e os vencimentos das
 *   faturas pelo mês financeiro. Com início no dia 1 é o mês de calendário.
 */
import type {
  Account,
  AppData,
  Cents,
  Debt,
  Investment,
  IsoDate,
  Transaction,
  TransactionStatus,
  YearMonth,
} from '@/types/entities';

import { addMonthsToMonth, financialMonthOf, todayISO } from './dates';
import {
  findInvoicePayment,
  dueDateOf,
  invoiceMonthForCard,
  invoiceMonthOfTransaction,
  invoiceTotal,
  isCreditTransaction,
} from './invoices';

export type LedgerData = Pick<AppData, 'transactions' | 'transfers' | 'balanceAdjustments' | 'invoicePayments'>;

export interface BalanceEvent {
  date: IsoDate;
  /** Variação do saldo (positiva entra, negativa sai). */
  delta: Cents;
  source: 'income' | 'expense' | 'transfer-in' | 'transfer-out' | 'adjustment' | 'invoice-payment';
}

/** Status "efetivo": pendente com data já passada vira atrasado. */
export function effectiveStatus(tx: Pick<Transaction, 'status' | 'date'>, today: IsoDate): TransactionStatus {
  return tx.status === 'pending' && tx.date < today ? 'overdue' : tx.status;
}

/** Todas as movimentações que mexem no saldo da conta (só o que já foi pago/efetivado). */
export function accountBalanceEvents(accountId: string, ledger: LedgerData): BalanceEvent[] {
  const events: BalanceEvent[] = [];

  for (const tx of ledger.transactions) {
    if (tx.status !== 'paid' || tx.accountId !== accountId || tx.paymentMethod === 'credit') continue;
    if (tx.kind === 'income') events.push({ date: tx.date, delta: tx.amount, source: 'income' });
    else events.push({ date: tx.date, delta: -tx.amount, source: 'expense' });
  }
  for (const t of ledger.transfers) {
    if (t.toAccountId === accountId) events.push({ date: t.date, delta: t.amount, source: 'transfer-in' });
    if (t.fromAccountId === accountId) events.push({ date: t.date, delta: -t.amount, source: 'transfer-out' });
  }
  for (const a of ledger.balanceAdjustments) {
    if (a.accountId === accountId) events.push({ date: a.date, delta: a.amount, source: 'adjustment' });
  }
  for (const p of ledger.invoicePayments) {
    if (p.accountId === accountId) events.push({ date: p.date, delta: -p.amount, source: 'invoice-payment' });
  }
  return events;
}

export function accountBalance(account: Pick<Account, 'id' | 'initialBalance'>, ledger: LedgerData): Cents {
  return accountBalanceEvents(account.id, ledger).reduce((sum, e) => sum + e.delta, account.initialBalance);
}

/** Saldo da conta ao fim do dia `date` (só movimentos até essa data). */
export function accountBalanceAt(
  account: Pick<Account, 'id' | 'initialBalance'>,
  ledger: LedgerData,
  date: IsoDate,
): Cents {
  return accountBalanceEvents(account.id, ledger)
    .filter((e) => e.date <= date)
    .reduce((sum, e) => sum + e.delta, account.initialBalance);
}

/** Soma dos saldos das contas que entram na carteira (não arquivadas). */
export function walletTotal(accounts: readonly Account[], ledger: LedgerData): Cents {
  return accounts
    .filter((a) => a.includeInWallet && !a.archived)
    .reduce((sum, a) => sum + accountBalance(a, ledger), 0);
}

// ------------------------------------------------------------ resumo do mês

export interface PaidToPay {
  paid: Cents;
  toPay: Cents;
}

export interface MonthSummary {
  month: YearMonth;
  income: { received: Cents; expected: Cents; total: Cents };
  /** Despesas do mês: fixas + variáveis fora do crédito + faturas que vencem no mês. */
  expenses: PaidToPay & { total: Cents };
  fixed: PaidToPay;
  variable: PaidToPay;
  /** Faturas de cartão que VENCEM no mês (pagas / a pagar). */
  invoices: PaidToPay;
  /** Receitas (previstas + recebidas) − despesas (pagas + a pagar). */
  balance: Cents;
  /** Lançamentos fora do crédito, pendentes e com data anterior a hoje. */
  overdue: { count: number; amount: Cents };
}

export type SummaryData = Pick<AppData, 'transactions' | 'cards' | 'invoicePayments'>;

/** `startDay` = `Settings.monthStartDay` (1 = mês de calendário). */
export function monthSummary(
  month: YearMonth,
  data: SummaryData,
  today: IsoDate = todayISO(),
  startDay = 1,
): MonthSummary {
  const fixed: PaidToPay = { paid: 0, toPay: 0 };
  const variable: PaidToPay = { paid: 0, toPay: 0 };
  const invoices: PaidToPay = { paid: 0, toPay: 0 };
  const income = { received: 0, expected: 0, total: 0 };
  const overdue = { count: 0, amount: 0 };

  for (const tx of data.transactions) {
    if (financialMonthOf(tx.date, startDay) !== month) continue;
    if (tx.kind === 'income') {
      if (tx.status === 'paid') income.received += tx.amount;
      else income.expected += tx.amount;
      continue;
    }
    // Compras no crédito entram pela fatura, no mês do vencimento.
    if (tx.paymentMethod === 'credit') continue;
    const bucket = tx.kind === 'fixed' ? fixed : variable;
    if (tx.status === 'paid') {
      bucket.paid += tx.amount;
    } else {
      bucket.toPay += tx.amount;
      if (effectiveStatus(tx, today) === 'overdue') {
        overdue.count += 1;
        overdue.amount += tx.amount;
      }
    }
  }
  income.total = income.received + income.expected;

  // A fatura é identificada pelo mês de fechamento, mas pesa no mês financeiro do VENCIMENTO. O vencimento cai no
  // mês de calendário do fechamento ou no seguinte, e um mês financeiro toca dois meses de calendário: então a
  // fatura que vence em `month` fechou no mês anterior, em `month` ou no seguinte (só com início depois do dia 1).
  for (const card of data.cards) {
    for (const invoiceMonth of [addMonthsToMonth(month, -1), month, addMonthsToMonth(month, 1)]) {
      if (financialMonthOf(dueDateOf(card, invoiceMonth), startDay) !== month) continue;
      const total = invoiceTotal(card, invoiceMonth, data.transactions);
      if (total === 0) continue;
      if (findInvoicePayment(card.id, invoiceMonth, data.invoicePayments)) invoices.paid += total;
      else invoices.toPay += total;
    }
  }

  const paid = fixed.paid + variable.paid + invoices.paid;
  const toPay = fixed.toPay + variable.toPay + invoices.toPay;
  const expenses = { paid, toPay, total: paid + toPay };
  return { month, income, expenses, fixed, variable, invoices, balance: income.total - expenses.total, overdue };
}

// ------------------------------------------------------------ sobra prevista

export type LeftoverStatus = 'green' | 'yellow' | 'red';

/** Sobra prevista = carteira − despesas a pagar do mês. */
export function projectedLeftover(wallet: Cents, summary: Pick<MonthSummary, 'expenses'>): Cents {
  return wallet - summary.expenses.toPay;
}

/**
 * Verde se a sobra é ≥ 10% das despesas do mês; amarelo se está entre 0 e 10%; vermelho se negativa.
 * (Sem despesas no mês, qualquer sobra ≥ 0 é verde.)
 */
export function leftoverStatus(leftover: Cents, monthExpensesTotal: Cents): LeftoverStatus {
  if (leftover < 0) return 'red';
  return leftover * 10 >= monthExpensesTotal ? 'green' : 'yellow';
}

// ----------------------------------------------------------------- patrimônio

/** Saldo devedor nominal: parcelas restantes × valor da parcela. Dívida recorrente não entra. */
export function debtRemaining(
  debt: Pick<Debt, 'type' | 'installmentAmount' | 'installmentsTotal' | 'installmentsPaid'>,
): Cents {
  if (debt.type === 'recurring') return 0;
  return Math.max(0, debt.installmentsTotal - debt.installmentsPaid) * debt.installmentAmount;
}

/**
 * Faturas em aberto: soma das faturas não pagas que já começaram (a aberta hoje e as anteriores ainda sem
 * pagamento). Parcelas de faturas futuras só entram quando a fatura delas abre.
 */
export function openInvoicesTotal(
  data: Pick<AppData, 'cards' | 'transactions' | 'invoicePayments'>,
  today: IsoDate,
): Cents {
  const cards = new Map(data.cards.map((c) => [c.id, { card: c, current: invoiceMonthForCard(today, c) }]));
  let sum = 0;
  for (const tx of data.transactions) {
    const entry = isCreditTransaction(tx) ? cards.get(tx.cardId ?? '') : undefined;
    if (!entry) continue;
    const month = invoiceMonthOfTransaction(tx, entry.card);
    if (month > entry.current || findInvoicePayment(entry.card.id, month, data.invoicePayments)) continue;
    sum += tx.amount;
  }
  return sum;
}

export interface NetWorth {
  wallet: Cents;
  investments: Cents;
  debts: Cents;
  /** Faturas de cartão em aberto (não pagas). */
  invoices: Cents;
  total: Cents;
}

export function netWorth(
  data: Pick<
    AppData,
    'accounts' | 'cards' | 'transactions' | 'transfers' | 'balanceAdjustments' | 'invoicePayments'
  > & {
    investments: readonly Investment[];
    debts: readonly Debt[];
  },
  today: IsoDate = todayISO(),
): NetWorth {
  const wallet = walletTotal(data.accounts, data);
  const investments = data.investments.reduce((sum, i) => sum + i.currentAmount, 0);
  const debts = data.debts.reduce((sum, d) => sum + debtRemaining(d), 0);
  const invoices = openInvoicesTotal(data, today);
  return { wallet, investments, debts, invoices, total: wallet + investments - debts - invoices };
}

// ---------------------------------------------------------- reserva de emergência

/** Média das despesas totais dos `months` meses que terminam em `endMonth` (inclusive). */
export function averageMonthlyExpenses(
  endMonth: YearMonth,
  months: number,
  data: SummaryData,
  today?: IsoDate,
  startDay = 1,
): Cents {
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError('A quantidade de meses deve ser um inteiro maior que zero.');
  }
  let sum = 0;
  for (let i = 0; i < months; i++) {
    sum += monthSummary(addMonthsToMonth(endMonth, -i), data, today, startDay).expenses.total;
  }
  return Math.round(sum / months);
}

/** Quantos meses de despesas a reserva de emergência cobre (`null` se não há despesa de referência). */
export function emergencyReserveMonths(
  investments: readonly Pick<Investment, 'type' | 'currentAmount'>[],
  avgMonthlyExpenses: Cents,
): number | null {
  if (avgMonthlyExpenses <= 0) return null;
  const reserve = investments.filter((i) => i.type === 'emergency_reserve').reduce((s, i) => s + i.currentAmount, 0);
  return reserve / avgMonthlyExpenses;
}
