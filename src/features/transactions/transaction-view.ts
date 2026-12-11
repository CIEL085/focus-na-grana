/** Rótulos e regras de exibição compartilhados pelas telas de lançamentos. */
import type { PaymentMethod, Transaction, TransactionKind } from '@/types/entities';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  pix: 'Pix',
  debit: 'Débito',
  cash: 'Dinheiro',
  credit: 'Crédito',
};

/**
 * Ganho usa "recebido/previsto"; despesa, "pago/pendente". Atrasado vale para os dois.
 * No crédito quem decide é a fatura: a compra fica "na fatura" até ela ser paga.
 */
export function statusMeta(tx: Pick<Transaction, 'status' | 'kind' | 'paymentMethod'>): { label: string; tone: Tone } {
  const { status, kind } = tx;
  if (tx.paymentMethod === 'credit' && status !== 'paid') {
    return status === 'overdue'
      ? { label: 'Fatura atrasada', tone: 'danger' }
      : { label: 'Na fatura', tone: 'neutral' };
  }
  if (status === 'overdue') return { label: 'Atrasado', tone: 'danger' };
  if (kind === 'income')
    return status === 'paid' ? { label: 'Recebido', tone: 'success' } : { label: 'Previsto', tone: 'info' };
  return status === 'paid' ? { label: 'Pago', tone: 'success' } : { label: 'Pendente', tone: 'warning' };
}

export const KIND_LABEL: Record<TransactionKind, string> = {
  variable: 'Gasto',
  fixed: 'Conta fixa',
  income: 'Ganho',
};

/** "3/10" para parcela; vazio fora de parcelamento. */
export const installmentLabel = (tx: Pick<Transaction, 'installment'>) =>
  tx.installment ? `${tx.installment.n}/${tx.installment.total}` : '';

/** Crédito é pago pela fatura; o resto se marca como pago na conta. */
export const canMarkPaid = (tx: Pick<Transaction, 'paymentMethod' | 'status'>) =>
  tx.paymentMethod !== 'credit' && tx.status !== 'paid';
