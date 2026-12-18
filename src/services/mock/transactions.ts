import { findInvoicePayment, invoiceMonthForCard, withInvoiceMonth } from '@/lib/invoices';
import { formatBRL, splitInstallments } from '@/lib/money';
import type { AppData, Transaction } from '@/types/entities';
import {
  markPaidInputSchema,
  transactionInputSchema,
  transactionUpdateSchema,
  type TransactionInput,
} from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import { listTransactions } from '../shared/compute';
import type { TransactionsService } from '../types';
import {
  isInPaidInvoice,
  markTransactionPaid,
  markTransactionPending,
  removeTransactions,
  viewTransaction,
} from './ledger';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput } from '../shared/util';

/** O que a regra de negócio (schema) precisa ver de um lançamento já existente. */
function asInput(tx: Transaction): TransactionInput {
  return {
    kind: tx.kind,
    amount: tx.amount,
    date: tx.date,
    description: tx.description,
    categoryId: tx.categoryId,
    tagIds: tx.tagIds,
    paymentMethod: tx.paymentMethod,
    ...(tx.accountId !== undefined && { accountId: tx.accountId }),
    ...(tx.cardId !== undefined && { cardId: tx.cardId }),
    ...(tx.recurrence !== undefined && { recurrence: tx.recurrence }),
    status: tx.status,
    ...(tx.debtId !== undefined && { debtId: tx.debtId }),
  };
}

/** Parcela de dívida: só despesa, fora do crédito e com o valor da parcela (senão o contador da dívida mente). */
function assertDebtLink(state: AppData, tx: TransactionInput): void {
  const debt = tx.debtId === undefined ? undefined : state.debts.find((d) => d.id === tx.debtId);
  if (!debt) return;
  if (tx.kind === 'income') {
    throw new ValidationError([{ path: 'kind', message: 'A parcela de uma dívida é uma despesa, não uma receita.' }]);
  }
  if (tx.paymentMethod === 'credit') {
    throw new ValidationError([{ path: 'paymentMethod', message: 'A parcela de uma dívida não é paga no crédito.' }]);
  }
  if (tx.amount !== debt.installmentAmount) {
    throw new ValidationError([
      { path: 'amount', message: `O valor deve ser o da parcela da dívida (${formatBRL(debt.installmentAmount)}).` },
    ]);
  }
}

function assertReferences(state: AppData, tx: TransactionInput): void {
  const category = state.categories.find((c) => c.id === tx.categoryId);
  if (!category) throw new ValidationError([{ path: 'categoryId', message: 'Categoria não encontrada.' }]);
  if (category.archived) throw new ValidationError([{ path: 'categoryId', message: 'Esta categoria está arquivada.' }]);
  if ((tx.kind === 'income') !== (category.kind === 'income')) {
    throw new ValidationError([
      {
        path: 'categoryId',
        message: tx.kind === 'income' ? 'Escolha uma categoria de receita.' : 'Escolha uma categoria de despesa.',
      },
    ]);
  }
  for (const id of tx.tagIds ?? []) {
    if (!state.tags.some((t) => t.id === id))
      throw new ValidationError([{ path: 'tagIds', message: 'Tag não encontrada.' }]);
  }
  if (tx.accountId !== undefined) {
    const account = state.accounts.find((a) => a.id === tx.accountId);
    if (!account) throw new ValidationError([{ path: 'accountId', message: 'Conta não encontrada.' }]);
    if (account.archived) throw new ValidationError([{ path: 'accountId', message: 'Esta conta está arquivada.' }]);
  }
  if (tx.cardId !== undefined && !state.cards.some((c) => c.id === tx.cardId)) {
    throw new ValidationError([{ path: 'cardId', message: 'Cartão não encontrado.' }]);
  }
  if (tx.debtId !== undefined && !state.debts.some((d) => d.id === tx.debtId)) {
    throw new ValidationError([{ path: 'debtId', message: 'Dívida não encontrada.' }]);
  }
}

/** Valida um lançamento contra o estado e devolve o estado com ele (sem gravar). No crédito parcelado, uma por parcela. */
function addTransaction(state: AppData, input: TransactionInput): { next: AppData; created: Transaction[] } {
  const data = parseInput(transactionInputSchema, input);
  assertReferences(state, data);

  const count = data.installments ?? 1;
  const isCredit = data.paymentMethod === 'credit';
  const card = isCredit ? state.cards.find((c) => c.id === data.cardId) : undefined;

  if (card) {
    // Fatura paga é fechada: não aceita compra nova nem retroativa nela.
    for (let i = 0; i < count; i++) {
      const month = invoiceMonthForCard(data.date, card, i);
      if (findInvoicePayment(card.id, month, state.invoicePayments)) {
        throw new ConflictError(`A fatura de ${month} deste cartão já foi paga. Use uma data posterior ao fechamento.`);
      }
    }
  }

  const defaultStatus = isCredit
    ? 'pending'
    : data.date <= today() && data.accountId !== undefined
      ? 'paid'
      : 'pending';
  const status = isCredit ? 'pending' : (data.status ?? defaultStatus);
  const purchaseId = count > 1 ? newId() : undefined;

  // Parcela de dívida nasce pendente e é "paga" pelo helper, que mantém o contador da dívida em dia.
  const payAfterCreate = status === 'paid' && data.debtId !== undefined && data.accountId !== undefined;
  const created = splitInstallments(data.amount, count).map<Transaction>((amount, index) => ({
    id: newId(),
    kind: data.kind,
    amount,
    date: data.date,
    description: data.description,
    categoryId: data.categoryId,
    tagIds: data.tagIds ?? [],
    paymentMethod: data.paymentMethod,
    status: payAfterCreate ? 'pending' : status,
    ...(data.accountId !== undefined && { accountId: data.accountId }),
    ...(data.cardId !== undefined && { cardId: data.cardId }),
    ...(count > 1 ? { installment: { n: index + 1, total: count } } : {}),
    ...(count === 1 && data.recurrence !== undefined && { recurrence: data.recurrence }),
    ...(purchaseId !== undefined && { purchaseId }),
    ...(data.debtId !== undefined && { debtId: data.debtId }),
  }));

  assertDebtLink(state, data);
  const stamped = card ? created.map((t) => withInvoiceMonth(t, card)) : created;
  let next: AppData = { ...state, transactions: [...state.transactions, ...stamped] };
  const first = created[0];
  if (payAfterCreate && first && data.accountId !== undefined) {
    next = markTransactionPaid(next, first.id, data.accountId);
  }
  return { next, created };
}

export function createTransactionsService(): TransactionsService {
  return {
    list: (filters = {}) =>
      run(() => {
        return listTransactions(readState(), filters, today());
      }),

    get: (id) =>
      run(() => {
        const state = readState();
        return viewTransaction(state, findById(state.transactions, id, 'Lançamento'));
      }),

    create: (input) =>
      run(() => {
        const { next, created } = addTransaction(readState(), input);
        writeState(next);
        return created.map((t) => viewTransaction(next, findById(next.transactions, t.id, 'Lançamento')));
      }),

    createMany: (inputs) =>
      run(() => {
        // Valida e aplica tudo em memória; só grava se todas passarem (uma escrita, nada pela metade).
        let next = readState();
        const created: Transaction[] = [];
        for (const input of inputs) {
          const result = addTransaction(next, input);
          next = result.next;
          created.push(...result.created);
        }
        if (created.length > 0) writeState(next);
        return created.map((t) => viewTransaction(next, findById(next.transactions, t.id, 'Lançamento')));
      }),

    update: (id, patch) =>
      run(() => {
        const { status: newStatus, accountId: newAccountId, ...rest } = parseInput(transactionUpdateSchema, patch);
        // `null` tira a conta; ausente mantém a atual.
        const fields = newAccountId === null ? rest : { ...rest, accountId: newAccountId };
        const state = readState();
        const current = findById(state.transactions, id, 'Lançamento');
        const wasCredit = current.paymentMethod === 'credit';

        if (wasCredit) {
          if (isInPaidInvoice(state, current))
            throw new ConflictError('Esta compra está em uma fatura já paga e não pode ser alterada.');
          if (newStatus !== undefined)
            throw new ConflictError('O status de compras no crédito depende do pagamento da fatura.');
        }
        if (fields.paymentMethod !== undefined && (fields.paymentMethod === 'credit') !== wasCredit) {
          throw new ConflictError(
            'Para trocar entre crédito e outras formas de pagamento, exclua o lançamento e lance de novo.',
          );
        }

        if (fields.debtId !== undefined && fields.debtId !== current.debtId && current.status === 'paid') {
          throw new ConflictError('Parcela já paga não muda de dívida: desfaça o pagamento antes.');
        }

        const siblings =
          current.purchaseId === undefined
            ? []
            : state.transactions.filter((t) => t.purchaseId === current.purchaseId && t.id !== id);
        // Data e cartão valem para a compra inteira: não dá para mover só uma parcela nem mexer em parcela já paga.
        // Só conta mudança real: mandar a mesma data/cartão de volta (ex.: formulário de renomear) não move nada.
        const changesDate = fields.date !== undefined && fields.date !== current.date;
        const changesCard = fields.cardId !== undefined && fields.cardId !== current.cardId;
        const movesPurchase = siblings.length > 0 && (changesDate || changesCard);
        if (movesPurchase && siblings.some((t) => isInPaidInvoice(state, t))) {
          throw new ConflictError(
            'Há parcelas desta compra em fatura já paga: a data e o cartão da compra não podem mudar.',
          );
        }

        const base: Transaction = newAccountId === null ? omitKey(current, 'accountId') : current;
        let merged = applyPatch(base, fields);
        const card = merged.cardId === undefined ? undefined : state.cards.find((c) => c.id === merged.cardId);
        if (wasCredit && card && (changesDate || changesCard)) {
          merged = withInvoiceMonth(merged, card);
        }
        const mergedInput = {
          ...asInput(merged),
          // Valida com o status que vai ficar (pago → pendente sem conta no mesmo salvamento é válido).
          status: !wasCredit && (newStatus ?? current.status) === 'paid' ? ('paid' as const) : ('pending' as const),
        };
        parseInput(transactionInputSchema, mergedInput);
        assertReferences(state, mergedInput);
        if (fields.debtId !== undefined || fields.amount !== undefined || fields.kind !== undefined) {
          assertDebtLink(state, mergedInput);
        }
        if (wasCredit && isInPaidInvoice(state, merged)) {
          throw new ConflictError('A nova data cai em uma fatura já paga.');
        }

        // Descrição, categoria e tags valem para a compra inteira, menos as parcelas de fatura já paga
        // (o histórico fechado não muda). Data e cartão valem para todas, já recalculando o mês da fatura.
        const shared = {
          description: merged.description,
          categoryId: merged.categoryId,
          tagIds: merged.tagIds,
        };
        const textEdit =
          fields.description !== undefined || fields.categoryId !== undefined || fields.tagIds !== undefined;
        const siblingIds = new Set(siblings.map((t) => t.id));
        const rebuilt = (t: Transaction): Transaction => {
          let sibling = t;
          if (textEdit && !isInPaidInvoice(state, t)) sibling = { ...sibling, ...shared };
          if (movesPurchase && card) {
            sibling = withInvoiceMonth({ ...sibling, date: merged.date, cardId: merged.cardId }, card);
          }
          return sibling;
        };
        let next: AppData = {
          ...state,
          transactions: state.transactions.map((t) => (t.id === id ? merged : siblingIds.has(t.id) ? rebuilt(t) : t)),
        };
        if (movesPurchase && next.transactions.some((t) => siblingIds.has(t.id) && isInPaidInvoice(next, t))) {
          throw new ConflictError('A nova data leva alguma parcela para uma fatura já paga.');
        }

        if (newStatus === 'paid') {
          if (merged.accountId === undefined)
            throw new ValidationError([{ path: 'accountId', message: 'Informe a conta.' }]);
          next = markTransactionPaid(next, id, merged.accountId);
        } else if (newStatus === 'pending' || newStatus === 'overdue') {
          next = markTransactionPending(next, id);
        }
        writeState(next);
        return viewTransaction(next, findById(next.transactions, id, 'Lançamento'));
      }),

    remove: (id, options) =>
      run(() => {
        const state = readState();
        const tx = findById(state.transactions, id, 'Lançamento');
        const targets =
          options?.wholePurchase === true && tx.purchaseId !== undefined
            ? state.transactions.filter((t) => t.purchaseId === tx.purchaseId)
            : [tx];
        if (targets.some((t) => isInPaidInvoice(state, t))) {
          throw new ConflictError('Há compras em uma fatura já paga; elas não podem ser removidas.');
        }
        writeState(removeTransactions(state, new Set(targets.map((t) => t.id))));
      }),

    markPaid: (id, input) =>
      run(() => {
        const data = parseInput(markPaidInputSchema, input ?? {});
        const state = readState();
        const tx = findById(state.transactions, id, 'Lançamento');
        const accountId = data.accountId ?? tx.accountId;
        if (accountId === undefined) throw new ValidationError([{ path: 'accountId', message: 'Informe a conta.' }]);
        const next = markTransactionPaid(state, id, accountId);
        writeState(next);
        return viewTransaction(next, findById(next.transactions, id, 'Lançamento'));
      }),

    markPending: (id) =>
      run(() => {
        const next = markTransactionPending(readState(), id);
        writeState(next);
        return viewTransaction(next, findById(next.transactions, id, 'Lançamento'));
      }),
  };
}
