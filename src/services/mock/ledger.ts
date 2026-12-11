/**
 * Operações compartilhadas sobre lançamentos (usadas por transactions e debts), sempre devolvendo
 * um novo `AppData`. Mantêm o contador `installmentsPaid` da dívida em sincronia com os lançamentos.
 */
import { effectiveStatus } from '@/lib/balances';
import { dueDateFor, findInvoicePayment, invoiceMonthOfTransaction, isCreditTransaction } from '@/lib/invoices';
import type { AppData, Debt, Transaction, TransactionStatus } from '@/types/entities';

import { ConflictError } from '../errors';
import { today } from './store';
import { findById } from './util';

/**
 * Lançamento como o app deve ver. Fora do crédito, pendente com data passada vira `overdue`.
 * No crédito o atraso é o da FATURA (venceu e não foi paga), não o da data da compra.
 */
export function viewTransaction(state: AppData, tx: Transaction): Transaction {
  let status: TransactionStatus;
  if (isCreditTransaction(tx)) {
    status = tx.status === 'paid' ? 'paid' : creditPendingStatus(state, tx);
  } else {
    status = effectiveStatus(tx, today());
  }
  return status === tx.status ? tx : { ...tx, status };
}

function creditPendingStatus(state: AppData, tx: Transaction): TransactionStatus {
  const card = state.cards.find((c) => c.id === tx.cardId);
  if (!card) return 'pending';
  const month = invoiceMonthOfTransaction(tx, card);
  if (findInvoicePayment(card.id, month, state.invoicePayments)) return 'pending';
  return today() > dueDateFor(month, card.closingDay, card.dueDay) ? 'overdue' : 'pending';
}

/** A fatura em que este lançamento de crédito cai já foi paga? (nesse caso ele não pode mudar) */
export function isInPaidInvoice(state: AppData, tx: Transaction): boolean {
  if (!isCreditTransaction(tx)) return false;
  const card = state.cards.find((c) => c.id === tx.cardId);
  if (!card) return false;
  return findInvoicePayment(card.id, invoiceMonthOfTransaction(tx, card), state.invoicePayments) !== undefined;
}

function withDebt(state: AppData, debtId: string | undefined, change: (debt: Debt) => Debt): AppData {
  if (debtId === undefined) return state;
  return { ...state, debts: state.debts.map((d) => (d.id === debtId ? change(d) : d)) };
}

/** Marca como paga/recebida na conta indicada. A data (vencimento) não muda. */
export function markTransactionPaid(state: AppData, txId: string, accountId: string): AppData {
  const tx = findById(state.transactions, txId, 'Lançamento');
  if (isCreditTransaction(tx)) throw new ConflictError('Compras no crédito são pagas junto com a fatura do cartão.');
  const account = findById(state.accounts, accountId, 'Conta');
  if (account.archived) throw new ConflictError('Escolha uma conta que não esteja arquivada.');
  if (tx.status === 'paid' && tx.accountId === accountId) return state;

  const wasPaid = tx.status === 'paid';
  const debt = tx.debtId === undefined ? undefined : state.debts.find((d) => d.id === tx.debtId);
  if (!wasPaid && debt && debt.type !== 'recurring' && debt.installmentsPaid >= debt.installmentsTotal) {
    throw new ConflictError('Esta dívida já está quitada.');
  }
  const next: Transaction = { ...tx, status: 'paid', accountId };
  const updated = { ...state, transactions: state.transactions.map((t) => (t.id === txId ? next : t)) };
  if (wasPaid) return updated;
  return withDebt(updated, tx.debtId, (d) => ({
    ...d,
    installmentsPaid:
      d.type === 'recurring' ? d.installmentsPaid + 1 : Math.min(d.installmentsTotal, d.installmentsPaid + 1),
  }));
}

/** Desfaz o pagamento (volta para pendente; a tela mostra "atrasado" se já venceu). */
export function markTransactionPending(state: AppData, txId: string): AppData {
  const tx = findById(state.transactions, txId, 'Lançamento');
  if (isCreditTransaction(tx))
    throw new ConflictError('Compras no crédito só voltam a pendente desfazendo o pagamento da fatura.');
  if (tx.status !== 'paid') return state;
  const updated = {
    ...state,
    transactions: state.transactions.map((t) => (t.id === txId ? { ...t, status: 'pending' as const } : t)),
  };
  return withDebt(updated, tx.debtId, (d) => ({ ...d, installmentsPaid: Math.max(0, d.installmentsPaid - 1) }));
}

/** Remove lançamentos pelos ids (ajusta o contador da dívida para os que estavam pagos). */
export function removeTransactions(state: AppData, ids: ReadonlySet<string>): AppData {
  let next: AppData = { ...state, transactions: state.transactions.filter((t) => !ids.has(t.id)) };
  for (const tx of state.transactions) {
    if (ids.has(tx.id) && tx.status === 'paid' && tx.debtId !== undefined) {
      next = withDebt(next, tx.debtId, (d) => ({ ...d, installmentsPaid: Math.max(0, d.installmentsPaid - 1) }));
    }
  }
  return next;
}
