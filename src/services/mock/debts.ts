import { addMonthsToMonth, dateInMonth, monthOf } from '@/lib/dates';
import type { AppData, Debt, Transaction } from '@/types/entities';
import { debtInputSchema, debtUpdateSchema, payInstallmentInputSchema, type DebtInput } from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { DebtsService, PayInstallmentResult } from '../types';
import { markTransactionPaid, viewTransaction } from './ledger';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput, replaceById } from './util';

/** Quantos meses de uma dívida recorrente (sem fim) ficam lançados adiante. */
const RECURRING_HORIZON_MONTHS = 12;

/** Primeiro vencimento de `dueDay` que ainda não passou. */
function nextDueDate(dueDay: number): string {
  const now = today();
  const thisMonth = dateInMonth(monthOf(now), dueDay);
  return thisMonth >= now ? thisMonth : dateInMonth(addMonthsToMonth(monthOf(now), 1), dueDay);
}

function installmentTx(debt: Debt, date: string, n: number | undefined): Transaction {
  return {
    id: newId(),
    kind: 'fixed',
    amount: debt.installmentAmount,
    date,
    description: debt.name,
    categoryId: debt.categoryId,
    tagIds: [],
    paymentMethod: 'debit',
    status: 'pending',
    debtId: debt.id,
    ...(n !== undefined
      ? { installment: { n, total: debt.installmentsTotal } }
      : { recurrence: { frequency: 'monthly' as const } }),
  };
}

/** Parcelas ainda não lançadas, a partir do próximo vencimento. */
function scheduleFor(debt: Debt): Transaction[] {
  const firstMonth = monthOf(nextDueDate(debt.dueDay));
  if (debt.type === 'recurring') {
    return Array.from({ length: RECURRING_HORIZON_MONTHS }, (_, i) =>
      installmentTx(debt, dateInMonth(addMonthsToMonth(firstMonth, i), debt.dueDay), undefined),
    );
  }
  const remaining = debt.installmentsTotal - debt.installmentsPaid;
  return Array.from({ length: Math.max(0, remaining) }, (_, i) =>
    installmentTx(debt, dateInMonth(addMonthsToMonth(firstMonth, i), debt.dueDay), debt.installmentsPaid + i + 1),
  );
}

function assertCategory(state: AppData, categoryId: string): void {
  const category = state.categories.find((c) => c.id === categoryId);
  if (!category) throw new ValidationError([{ path: 'categoryId', message: 'Categoria não encontrada.' }]);
  if (category.kind === 'income')
    throw new ValidationError([{ path: 'categoryId', message: 'Escolha uma categoria de despesa.' }]);
}

export function createDebtsService(): DebtsService {
  return {
    list: () => run(() => [...readState().debts].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))),

    get: (id) => run(() => findById(readState().debts, id, 'Dívida')),

    create: (input) =>
      run(() => {
        const data = parseInput(debtInputSchema, input);
        const state = readState();
        assertCategory(state, data.categoryId);
        const debt: Debt = {
          id: newId(),
          name: data.name,
          type: data.type,
          totalAmount: data.totalAmount ?? data.installmentsTotal * data.installmentAmount,
          installmentAmount: data.installmentAmount,
          installmentsTotal: data.installmentsTotal,
          installmentsPaid: data.installmentsPaid ?? 0,
          ...(data.interestRate !== undefined && { interestRate: data.interestRate }),
          dueDay: data.dueDay,
          categoryId: data.categoryId,
        };
        writeState({
          ...state,
          debts: [...state.debts, debt],
          transactions: [...state.transactions, ...scheduleFor(debt)],
        });
        return debt;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(debtUpdateSchema, patch);
        const state = readState();
        const current = findById(state.debts, id, 'Dívida');
        const recompute =
          data.totalAmount === undefined &&
          (data.installmentAmount !== undefined || data.installmentsTotal !== undefined);
        let next = applyPatch(current, data);
        if (recompute) next = { ...next, totalAmount: next.installmentsTotal * next.installmentAmount };
        const check: DebtInput = {
          name: next.name,
          type: next.type,
          installmentAmount: next.installmentAmount,
          installmentsTotal: next.installmentsTotal,
          installmentsPaid: next.installmentsPaid,
          dueDay: next.dueDay,
          categoryId: next.categoryId,
        };
        parseInput(debtInputSchema, check);
        assertCategory(state, next.categoryId);

        // Parcelas ainda não pagas acompanham o novo valor, vencimento e categoria.
        const transactions = state.transactions.map((t) =>
          t.debtId === id && t.status !== 'paid'
            ? {
                ...t,
                amount: next.installmentAmount,
                categoryId: next.categoryId,
                description: next.name,
                date: dateInMonth(monthOf(t.date), next.dueDay),
              }
            : t,
        );
        writeState({ ...state, debts: replaceById(state.debts, next), transactions });
        return next;
      }),

    remove: (id) =>
      run(() => {
        const state = readState();
        findById(state.debts, id, 'Dívida');
        if (state.goals.some((g) => g.linkedDebtId === id && g.status !== 'archived')) {
          throw new ConflictError('Há uma meta vinculada a esta dívida. Arquive ou edite a meta primeiro.');
        }
        writeState({
          ...state,
          debts: state.debts.filter((d) => d.id !== id),
          // Parcelas futuras somem; o que já foi pago continua no histórico, sem o vínculo.
          transactions: state.transactions
            .filter((t) => !(t.debtId === id && t.status !== 'paid'))
            .map((t) => (t.debtId === id ? omitKey(t, 'debtId') : t)),
          goals: state.goals.map((g) => (g.linkedDebtId === id ? omitKey(g, 'linkedDebtId') : g)),
        });
      }),

    listInstallments: (debtId) =>
      run(() => {
        const state = readState();
        findById(state.debts, debtId, 'Dívida');
        return state.transactions
          .filter((t) => t.debtId === debtId)
          .map(viewTransaction)
          .sort((a, b) => a.date.localeCompare(b.date));
      }),

    payInstallment: (input) =>
      run((): PayInstallmentResult => {
        const data = parseInput(payInstallmentInputSchema, input);
        let state = readState();
        const debt = findById(state.debts, data.debtId, 'Dívida');
        if (debt.type !== 'recurring' && debt.installmentsPaid >= debt.installmentsTotal) {
          throw new ConflictError('Esta dívida já está quitada.');
        }
        let target = state.transactions
          .filter((t) => t.debtId === debt.id && t.status !== 'paid')
          .sort((a, b) => a.date.localeCompare(b.date))[0];
        if (!target) {
          // Sem parcela lançada: cria a próxima no vencimento seguinte.
          const created = scheduleFor(debt)[0];
          if (!created) throw new ConflictError('Não há parcela para pagar.');
          state = { ...state, transactions: [...state.transactions, created] };
          target = created;
        }
        const next = markTransactionPaid(state, target.id, data.accountId);
        writeState(next);
        return {
          debt: findById(next.debts, debt.id, 'Dívida'),
          transaction: viewTransaction(findById(next.transactions, target.id, 'Lançamento')),
        };
      }),
  };
}
