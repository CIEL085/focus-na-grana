/**
 * Faturas do cartão (docs/CONTRATOS.md):
 * - A fatura é identificada pelo mês do FECHAMENTO (`YYYY-MM`).
 * - Compra com dia ANTERIOR ao `closingDay` entra na fatura que fecha naquele mês; compra NO dia do
 *   fechamento ou depois entra na do mês seguinte.
 * - Parcela `n` cai na fatura base + (n − 1) meses.
 * - O mês da fatura é GRAVADO no lançamento (`invoiceMonth`) na criação.
 * - Mudar fechamento/vencimento vale a partir do PRÓXIMO ciclo (`Card.rules`, ver `withNewCardRule`): cada fatura
 *   usa a regra vigente para o seu mês; faturas já fechadas mantêm fechamento, vencimento e status.
 * - Vencimento: `dueDay` do mês do fechamento se `dueDay > closingDay`; senão, do mês seguinte.
 * - Dia 31 em mês curto: o dia é limitado ao último dia do mês (fechamento e vencimento).
 * - "Fatura atual" = a próxima a vencer (`currentInvoiceMonth`), não necessariamente a que fecha agora.
 */
import type { Card, Cents, InvoicePayment, IsoDate, Transaction, YearMonth } from '@/types/entities';

import { addMonthsToMonth, dateInMonth, daysInMonth, monthOf } from './dates';

type CardRules = Pick<Card, 'closingDay' | 'dueDay' | 'rules'>;

/** Regra (fechamento/vencimento) vigente para a fatura do mês `invoiceMonth`. */
export function ruleFor(card: CardRules, invoiceMonth: YearMonth): { closingDay: number; dueDay: number } {
  let found: { closingDay: number; dueDay: number } = card;
  for (const r of card.rules ?? []) if (r.fromInvoiceMonth <= invoiceMonth) found = r;
  return found;
}

export const closingDateOf = (card: CardRules, invoiceMonth: YearMonth): IsoDate =>
  closingDateFor(invoiceMonth, ruleFor(card, invoiceMonth).closingDay);

export const dueDateOf = (card: CardRules, invoiceMonth: YearMonth): IsoDate => {
  const r = ruleFor(card, invoiceMonth);
  return dueDateFor(invoiceMonth, r.closingDay, r.dueDay);
};

/** `invoiceMonthFor` usando a regra do cartão vigente no mês da compra. */
export function invoiceMonthForCard(purchaseDate: IsoDate, card: CardRules, installmentIndex = 0): YearMonth {
  return invoiceMonthFor(purchaseDate, ruleFor(card, monthOf(purchaseDate)).closingDay, installmentIndex);
}

/**
 * Cartão com novo fechamento/vencimento, valendo do próximo ciclo: a fatura aberta hoje só muda se o novo
 * fechamento ainda não passou; senão (e para todas as já fechadas) vale a regra anterior.
 */
export function withNewCardRule(card: Card, closingDay: number, dueDay: number, today: IsoDate): Card {
  if (closingDay === card.closingDay && dueDay === card.dueDay) return card;
  const open = invoiceMonthForCard(today, card);
  const from = today < closingDateFor(open, closingDay) ? open : addMonthsToMonth(open, 1);
  // shortcut: o histórico não é podado, cresce 1 item por mudança de regra.
  const history = card.rules ?? [{ fromInvoiceMonth: '0001-01', closingDay: card.closingDay, dueDay: card.dueDay }];
  return {
    ...card,
    closingDay,
    dueDay,
    rules: [...history.filter((r) => r.fromInvoiceMonth < from), { fromInvoiceMonth: from, closingDay, dueDay }],
  };
}

/**
 * Recarimba com a regra nova os créditos do cartão ainda não pagos cujo mês gravado é >= o mês em que a regra
 * nova passa a valer (ela vale para compras já feitas nessa fatura aberta). Faturas pagas e anteriores não mudam.
 * Parcelas são recalculadas uma a uma pela data da compra e pelo número da parcela.
 */
export function restampForNewRule(
  card: Card,
  transactions: readonly Transaction[],
  payments: readonly InvoicePayment[],
): Transaction[] {
  const from = card.rules?.at(-1)?.fromInvoiceMonth;
  if (from === undefined) return [...transactions];
  return transactions.map((tx) =>
    isCreditTransaction(tx) &&
    tx.cardId === card.id &&
    invoiceMonthOfTransaction(tx, card) >= from &&
    !findInvoicePayment(card.id, invoiceMonthOfTransaction(tx, card), payments)
      ? withInvoiceMonth(tx, card)
      : tx,
  );
}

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
  return tx.invoiceMonth ?? invoiceMonthForCard(tx.date, card, (tx.installment?.n ?? 1) - 1);
}

/** Copia o lançamento gravando nele o mês da fatura pela regra vigente (usar ao criar ou mudar data/cartão). */
export function withInvoiceMonth(tx: Transaction, card: CardRules): Transaction {
  return { ...tx, invoiceMonth: invoiceMonthForCard(tx.date, card, (tx.installment?.n ?? 1) - 1) };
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
  if (today < closingDateOf(card, month)) return 'open';
  if (total <= 0) return 'empty';
  if (today > dueDateOf(card, month)) return 'overdue';
  return 'closed';
}

/**
 * Mês da fatura "atual" do cartão = a PRÓXIMA A VENCER: a mais antiga não paga, com lançamentos, cujo vencimento ainda
 * não passou (vencimento ≥ hoje). Assim, com a fatura de novembro fechada e vencendo em 12/12, ela é a atual até ser
 * paga ou vencer; depois passa a ser a que está aberta. Sem nenhuma assim (tudo pago, vazio ou vencido), a atual é a
 * fatura aberta hoje (`invoiceMonthForCard`). Faturas vencidas e não pagas continuam aparecendo como atrasadas.
 */
export function currentInvoiceMonth(
  card: Pick<Card, 'id'> & CardRules,
  transactions: readonly Transaction[],
  payments: readonly InvoicePayment[],
  today: IsoDate,
): YearMonth {
  const months = new Set<YearMonth>();
  for (const tx of transactions) {
    if (isCreditTransaction(tx) && tx.cardId === card.id) months.add(invoiceMonthOfTransaction(tx, card));
  }
  const next = [...months]
    .sort()
    .find(
      (month) =>
        dueDateOf(card, month) >= today &&
        !findInvoicePayment(card.id, month, payments) &&
        invoiceTotal(card, month, transactions) > 0,
    );
  return next ?? invoiceMonthForCard(today, card);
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
  const currentInvoice = invoiceMonthForCard(today, card);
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
      dueDate: dueDateOf(card, invoiceMonth),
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
