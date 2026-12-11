import { monthOf } from '@/lib/dates';
import { findInvoicePayment, invoiceMonthFor } from '@/lib/invoices';
import { splitInstallments } from '@/lib/money';
import type { AppData, Transaction } from '@/types/entities';
import {
  markPaidInputSchema,
  transactionInputSchema,
  transactionUpdateSchema,
  type TransactionInput,
} from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { TransactionFilters, TransactionsService } from '../types';
import {
  isInPaidInvoice,
  markTransactionPaid,
  markTransactionPending,
  removeTransactions,
  viewTransaction,
} from './ledger';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, parseInput, replaceById } from './util';

const asArray = <T>(value: T | readonly T[] | undefined): readonly T[] | undefined =>
  value === undefined ? undefined : Array.isArray(value) ? (value as readonly T[]) : [value as T];

/** Minúsculas e sem acento, para busca. */
const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function matches(tx: Transaction, filters: TransactionFilters, tagNames: ReadonlyMap<string, string>): boolean {
  const { month, from, to, minAmount, maxAmount } = filters;
  if (month !== undefined && monthOf(tx.date) !== month) return false;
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

export function createTransactionsService(): TransactionsService {
  return {
    list: (filters = {}) =>
      run(() => {
        const state = readState();
        const tagNames = new Map(state.tags.map((t) => [t.id, t.name]));
        return state.transactions
          .map(viewTransaction)
          .filter((tx) => matches(tx, filters, tagNames))
          .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      }),

    get: (id) => run(() => viewTransaction(findById(readState().transactions, id, 'Lançamento'))),

    create: (input) =>
      run(() => {
        const data = parseInput(transactionInputSchema, input);
        const state = readState();
        assertReferences(state, data);

        const count = data.installments ?? 1;
        const isCredit = data.paymentMethod === 'credit';
        const card = isCredit ? state.cards.find((c) => c.id === data.cardId) : undefined;

        if (card) {
          // Fatura paga é fechada: não aceita compra nova nem retroativa nela.
          for (let i = 0; i < count; i++) {
            const month = invoiceMonthFor(data.date, card.closingDay, i);
            if (findInvoicePayment(card.id, month, state.invoicePayments)) {
              throw new ConflictError(
                `A fatura de ${month} deste cartão já foi paga. Use uma data posterior ao fechamento.`,
              );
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

        let next: AppData = { ...state, transactions: [...state.transactions, ...created] };
        const first = created[0];
        if (payAfterCreate && first && data.accountId !== undefined) {
          next = markTransactionPaid(next, first.id, data.accountId);
        }
        writeState(next);
        return created.map((t) => viewTransaction(findById(next.transactions, t.id, 'Lançamento')));
      }),

    update: (id, patch) =>
      run(() => {
        const { status: newStatus, ...fields } = parseInput(transactionUpdateSchema, patch);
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

        const merged = applyPatch(current, fields);
        const mergedInput = {
          ...asInput(merged),
          status: wasCredit ? 'pending' : current.status === 'overdue' ? 'pending' : current.status,
        };
        parseInput(transactionInputSchema, mergedInput);
        assertReferences(state, mergedInput);
        if (wasCredit && isInPaidInvoice(state, merged)) {
          throw new ConflictError('A nova data cai em uma fatura já paga.');
        }

        // Descrição, categoria e tags valem para a compra inteira (todas as parcelas).
        const shared = {
          description: merged.description,
          categoryId: merged.categoryId,
          tagIds: merged.tagIds,
        };
        const siblingEdit =
          current.purchaseId !== undefined &&
          (fields.description !== undefined || fields.categoryId !== undefined || fields.tagIds !== undefined);
        let next: AppData = {
          ...state,
          transactions: siblingEdit
            ? state.transactions.map((t) =>
                t.id === id ? merged : t.purchaseId === current.purchaseId ? { ...t, ...shared } : t,
              )
            : replaceById(state.transactions, merged),
        };

        if (newStatus === 'paid') {
          if (merged.accountId === undefined)
            throw new ValidationError([{ path: 'accountId', message: 'Informe a conta.' }]);
          next = markTransactionPaid(next, id, merged.accountId);
        } else if (newStatus === 'pending' || newStatus === 'overdue') {
          next = markTransactionPending(next, id);
        }
        writeState(next);
        return viewTransaction(findById(next.transactions, id, 'Lançamento'));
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
        return viewTransaction(findById(next.transactions, id, 'Lançamento'));
      }),

    markPending: (id) =>
      run(() => {
        const next = markTransactionPending(readState(), id);
        writeState(next);
        return viewTransaction(findById(next.transactions, id, 'Lançamento'));
      }),
  };
}
