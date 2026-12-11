/**
 * Faturas do cartão (docs/CONTRATOS.md):
 * - A fatura é identificada pelo mês do FECHAMENTO (`YYYY-MM`).
 * - Compra com dia ANTERIOR ao `closingDay` entra na fatura que fecha naquele mês; compra NO dia do
 *   fechamento ou depois entra na do mês seguinte.
 * - Parcela `n` cai na fatura base + (n − 1) meses.
 * - O mês da fatura é GRAVADO no lançamento (`invoiceMonth`) na criação: mudar o dia de fechamento do cartão
 *   depois só afeta lançamentos novos, nunca faturas já fechadas. Sem o campo (dado antigo), calcula pela regra atual.
 * - Vencimento: `dueDay` do mês do fechamento se `dueDay > closingDay`; senão, do mês seguinte.
 * - Dia 31 em mês curto: o dia é limitado ao último dia do mês (fechamento e vencimento).
 */
import type { Card, Cents, InvoicePayment, IsoDate, Transaction, YearMonth } from '@/types/entities';

import { addMonthsToMonth, dateInMonth, daysInMonth, monthOf } from './dates';

type CardRules = Pick<Card, 'closingDay' | 'dueDay'>;

/**
 * Mês (de fechamento) da fatura em que cai uma compra.
 * `installmentIndex` é 0-based: a 1ª parcela é 0, a 2ª é 1...
 */
export function invoiceMonthFor(purchaseDate: IsoDate, closingDay: number, installmentIndex = 0): YearMonth {
  const month = monthOf(purchaseDate);
  const day = Number(purchaseDate.slice(8, 10));
  const effectiveClosingDay = Math.min(closingDay, daysInMonth(month));
  const baseMonth = day < effectiveClosingDay ? month : addMonthsToMonth(month, 1);
  return addMonthsToMonth(baseMonth, installmentIndex);
}

/** Data de fechamento da fatura do mês `invoiceMonth`. */
export function closingDateFor(invoiceMonth: YearMonth, closingDay: number): IsoDate {
  return dateInMonth(invoiceMonth, closingDay);
}

/** Data de vencimento da fatura que fecha em `invoiceMonth`. */
export function dueDateFor(invoiceMonth: YearMonth, closingDay: number, dueDay: number): IsoDate {
  const dueMonth = dueDay > closingDay ? invoiceMonth : addMonthsToMonth(invoiceMonth, 1);
  return dateInMonth(dueMonth, dueDay);
}

/** Compra feita no crédito. */
export function isCreditTransaction(tx: Transaction): boolean {
  return tx.paymentMethod === 'credit' && tx.cardId !== undefined;
}

/** Mês da fatura em que uma transação de crédito cai: o gravado no lançamento ou, sem ele, o calculado. */
export function invoiceMonthOfTransaction(tx: Transaction, card: CardRules): YearMonth {
  return tx.invoiceMonth ?? invoiceMonthFor(tx.date, card.closingDay, (tx.installment?.n ?? 1) - 1);
}

/** Copia o lançamento gravando nele o mês da fatura pela regra ATUAL do cartão (usar ao criar ou mudar data/cartão). */
export function withInvoiceMonth(tx: Transaction, card: CardRules): Transaction {
  return { ...tx, invoiceMonth: invoiceMonthFor(tx.date, card.closingDay, (tx.installment?.n ?? 1) - 1) };
}

/** Transações (parcelas/compras) atribuídas à fatura `month` do cartão. */
export function invoiceTransactions(
  card: Pick<Card, 'id'> & CardRules,
  month: YearMonth,
  transactions: readonly Transaction[],
): Transaction[] {
  return transactions.filter(
    (tx) => isCreditTransaction(tx) && tx.cardId === card.id && invoiceMonthOfTransaction(tx, card) === month,
  );
}

/** Total da fatura = soma das parcelas/compras do ciclo. */
export function invoiceTotal(
  card: Pick<Card, 'id'> & CardRules,
  month: YearMonth,
  transactions: readonly Transaction[],
): Cents {
  return invoiceTransactions(card, month, transactions).reduce((sum, tx) => sum + tx.amount, 0);
}

/** Pagamento registrado da fatura, se houver. */
export function findInvoicePayment(
  cardId: string,
  month: YearMonth,
  payments: readonly InvoicePayment[],
): InvoicePayment | undefined {
  return payments.find((p) => p.cardId === cardId && p.invoiceMonth === month);
}

export type InvoiceStatus = 'open' | 'closed' | 'overdue' | 'paid' | 'empty';

/**
 * - `paid`: existe pagamento.
 * - `open`: ainda não fechou (hoje < data de fechamento).
 * - `empty`: ciclo já fechado sem nenhum lançamento (`total` 0): não há o que pagar, então não há pendência.
 * - `overdue`: fechada, não paga e já passou do vencimento.
 * - `closed`: fechada, não paga, dentro do prazo.
 */
export function invoiceStatus(
  card: Pick<Card, 'id'> & CardRules,
  month: YearMonth,
  payments: readonly InvoicePayment[],
  today: IsoDate,
  total: Cents,
): InvoiceStatus {
  if (findInvoicePayment(card.id, month, payments)) return 'paid';
  if (today < closingDateFor(month, card.closingDay)) return 'open';
  if (total <= 0) return 'empty';
  if (today > dueDateFor(month, card.closingDay, card.dueDay)) return 'overdue';
  return 'closed';
}

export interface FutureInvoice {
  invoiceMonth: YearMonth;
  dueDate: IsoDate;
  total: Cents;
  transactions: Transaction[];
}

/**
 * Parcelas que ainda vão cair em faturas FUTURAS do cartão (depois da fatura aberta hoje),
 * agrupadas por fatura, em ordem cronológica.
 */
export function futureInstallments(
  card: Pick<Card, 'id'> & CardRules,
  transactions: readonly Transaction[],
  today: IsoDate,
): FutureInvoice[] {
  const currentInvoice = invoiceMonthFor(today, card.closingDay);
  const byMonth = new Map<YearMonth, Transaction[]>();
  for (const tx of transactions) {
    if (!isCreditTransaction(tx) || tx.cardId !== card.id || (tx.installment?.total ?? 1) < 2) continue;
    const month = invoiceMonthOfTransaction(tx, card);
    if (month <= currentInvoice) continue;
    byMonth.set(month, [...(byMonth.get(month) ?? []), tx]);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([invoiceMonth, txs]) => ({
      invoiceMonth,
      dueDate: dueDateFor(invoiceMonth, card.closingDay, card.dueDay),
      total: txs.reduce((sum, tx) => sum + tx.amount, 0),
      transactions: txs,
    }));
}

/**
 * Limite usado: tudo que já foi comprado no cartão (data da compra até hoje) e ainda não foi pago.
 * Inclui as parcelas futuras de compras já feitas, que também comprometem o limite; lançamentos com data
 * da compra no futuro (ex.: assinaturas previstas) ainda não comprometem.
 */
export function cardUsedLimit(
  card: Pick<Card, 'id'> & CardRules,
  transactions: readonly Transaction[],
  payments: readonly InvoicePayment[],
  today: IsoDate,
): Cents {
  return transactions.reduce((sum, tx) => {
    if (!isCreditTransaction(tx) || tx.cardId !== card.id || tx.date > today) return sum;
    const month = invoiceMonthOfTransaction(tx, card);
    return findInvoicePayment(card.id, month, payments) ? sum : sum + tx.amount;
  }, 0);
}
