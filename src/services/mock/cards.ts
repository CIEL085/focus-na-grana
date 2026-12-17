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
  restampForNewRule,
  withNewCardRule,
} from '@/lib/invoices';
import { formatBRL } from '@/lib/money';
import type { AppData, Card, InvoicePayment, YearMonth } from '@/types/entities';
import { cardInputSchema, cardUpdateSchema, payInvoiceInputSchema } from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { CardsService, CardUsage, Invoice } from '../types';
import { readState, run, today, writeState } from './store';
import { applyPatch, assertMonth, findById, newId, parseInput, replaceById } from './util';

function buildInvoice(state: AppData, card: Card, month: YearMonth): Invoice {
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
    status: invoiceStatus(card, month, state.invoicePayments, today(), total),
    total,
    transactions,
    payment,
  };
}

export function createCardsService(): CardsService {
  return {
    list: () => run(() => readState().cards),

    get: (id) => run(() => findById(readState().cards, id, 'Cartão')),

    create: (input) =>
      run(() => {
        const data = parseInput(cardInputSchema, input);
        const state = readState();
        const card: Card = { id: newId(), ...data };
        writeState({ ...state, cards: [...state.cards, card] });
        return card;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(cardUpdateSchema, patch);
        const state = readState();
        const current = findById(state.cards, id, 'Cartão');
        const next = applyPatch(
          withNewCardRule(current, data.closingDay ?? current.closingDay, data.dueDay ?? current.dueDay, today()),
          data,
        );
        const transactions =
          next.rules === current.rules
            ? state.transactions
            : restampForNewRule(next, state.transactions, state.invoicePayments);
        writeState({ ...state, cards: replaceById(state.cards, next), transactions });
        return next;
      }),

    remove: (id) =>
      run(() => {
        const state = readState();
        findById(state.cards, id, 'Cartão');
        if (state.transactions.some((t) => t.cardId === id) || state.invoicePayments.some((p) => p.cardId === id)) {
          throw new ConflictError('Este cartão tem lançamentos e não pode ser removido.');
        }
        writeState({ ...state, cards: state.cards.filter((c) => c.id !== id) });
      }),

    listWithUsage: () =>
      run(() => {
        const state = readState();
        return state.cards.map<CardUsage>((card) => {
          const used = cardUsedLimit(card, state.transactions, state.invoicePayments, today());
          return {
            card,
            used,
            available: card.limit - used,
            usedRatio: card.limit > 0 ? used / card.limit : 0,
            currentInvoiceMonth: currentInvoiceMonth(card, state.transactions, state.invoicePayments, today()),
          };
        });
      }),

    getInvoice: (cardId, month) =>
      run(() => {
        assertMonth(month);
        const state = readState();
        return buildInvoice(state, findById(state.cards, cardId, 'Cartão'), month);
      }),

    listInvoices: (cardId) =>
      run(() => {
        const state = readState();
        const card = findById(state.cards, cardId, 'Cartão');
        const months = new Set<YearMonth>();
        for (const tx of state.transactions) {
          if (tx.cardId === card.id && isCreditTransaction(tx)) months.add(invoiceMonthOfTransaction(tx, card));
        }
        return [...months].sort().map((month) => buildInvoice(state, card, month));
      }),

    payInvoice: (input) =>
      run(() => {
        const data = parseInput(payInvoiceInputSchema, input);
        const state = readState();
        const card = findById(state.cards, data.cardId, 'Cartão');
        const account = findById(state.accounts, data.accountId, 'Conta');
        if (account.archived) throw new ConflictError('Escolha uma conta que não esteja arquivada.');

        const invoice = buildInvoice(state, card, data.invoiceMonth);
        if (invoice.status === 'paid') throw new ConflictError('Esta fatura já foi paga.');
        if (invoice.status === 'open')
          throw new ConflictError('A fatura ainda não fechou: só dá para pagar depois do fechamento.');
        if (invoice.total <= 0) throw new ConflictError('Esta fatura não tem lançamentos.');
        if (data.expectedAmount !== undefined && data.expectedAmount !== invoice.total) {
          throw new ValidationError([
            {
              path: 'expectedAmount',
              message: `O total desta fatura mudou para ${formatBRL(invoice.total)}. Confira o novo valor e confirme de novo.`,
            },
          ]);
        }

        // O dinheiro só sai depois do fechamento e não pode ser datado no futuro.
        const paidOn = data.date ?? today();
        if (paidOn > today()) {
          throw new ValidationError([{ path: 'date', message: 'A data do pagamento não pode ser futura.' }]);
        }
        if (paidOn < invoice.closingDate) {
          throw new ValidationError([
            { path: 'date', message: 'A data do pagamento não pode ser antes do fechamento.' },
          ]);
        }

        const payment: InvoicePayment = {
          id: newId(),
          cardId: card.id,
          accountId: account.id,
          invoiceMonth: data.invoiceMonth,
          amount: invoice.total,
          date: paidOn,
        };
        const paidIds = new Set(invoice.transactions.map((t) => t.id));
        writeState({
          ...state,
          invoicePayments: [...state.invoicePayments, payment],
          transactions: state.transactions.map((t) => (paidIds.has(t.id) ? { ...t, status: 'paid' as const } : t)),
        });
        return payment;
      }),
  };
}
