import { addMonthsToMonth, dateInMonth, monthOf } from '@/lib/dates';
import type { AppData, Debt, Transaction } from '@/types/entities';
import { debtInputSchema, debtUpdateSchema, payInstallmentInputSchema, type DebtInput } from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { DebtsService, PayInstallmentResult } from '../types';
import { markTransactionPaid, viewTransaction } from './ledger';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput, replaceById } from '../shared/util';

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

/**
 * Próxima parcela DEPOIS da última já lançada (nunca repete um vencimento): mês seguinte ao do último
 * lançamento da dívida, numerada a partir do maior número existente.
 */
function nextInstallmentTx(debt: Debt, transactions: readonly Transaction[]): Transaction {
  const own = transactions.filter((t) => t.debtId === debt.id);
  const lastDate = own.map((t) => t.date).sort((a, b) => b.localeCompare(a))[0];
  const month = lastDate === undefined ? monthOf(nextDueDate(debt.dueDay)) : addMonthsToMonth(monthOf(lastDate), 1);
  const lastNumber = Math.max(debt.installmentsPaid, ...own.map((t) => t.installment?.n ?? 0));
  return installmentTx(debt, dateInMonth(month, debt.dueDay), debt.type === 'recurring' ? undefined : lastNumber + 1);
}

/**
 * Deixa as parcelas PENDENTES coerentes com a dívida: sobram exatamente `total − pagas` (as pagas ficam como estão),
 * renumeradas em sequência; se faltam, lança as próximas depois da última. Recorrente não tem número finito.
 */
function reconcilePending(debt: Debt, transactions: readonly Transaction[]): Transaction[] {
  const isPending = (t: Transaction): boolean => t.debtId === debt.id && t.status !== 'paid';
  if (debt.type === 'recurring') {
    return transactions.map((t) =>
      isPending(t) ? { ...omitKey(t, 'installment'), recurrence: { frequency: 'monthly' as const } } : t,
    );
  }
  const remaining = Math.max(0, debt.installmentsTotal - debt.installmentsPaid);
  const keptPending = transactions
    .filter(isPending)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, remaining)
    .map((t, i) => ({
      ...omitKey(t, 'recurrence'),
      installment: { n: debt.installmentsPaid + i + 1, total: debt.installmentsTotal },
    }));
  const result = [...transactions.filter((t) => !isPending(t)), ...keptPending];
  for (let i = keptPending.length; i < remaining; i++) result.push(nextInstallmentTx(debt, result));
  return result;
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

        const linkedGoal = state.goals.some((g) => g.linkedDebtId === id && g.status !== 'archived');
        if (linkedGoal && (next.type === 'recurring' || next.installmentsTotal < 1)) {
          throw new ConflictError(
            'Há uma meta vinculada: a dívida precisa continuar com um total de parcelas definido.',
          );
        }

        // Parcelas ainda não pagas acompanham o novo valor, vencimento e categoria.
        const updated = state.transactions.map((t) =>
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
        writeState({
          ...state,
          debts: replaceById(state.debts, next),
          transactions: reconcilePending(next, updated),
        });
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
          .map((t) => viewTransaction(state, t))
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
          // Sem parcela pendente: lança a seguinte, depois da última já lançada.
          const created = nextInstallmentTx(debt, state.transactions);
          state = { ...state, transactions: [...state.transactions, created] };
          target = created;
        }
        const next = markTransactionPaid(state, target.id, data.accountId);
        writeState(next);
        return {
          debt: findById(next.debts, debt.id, 'Dívida'),
          transaction: viewTransaction(next, findById(next.transactions, target.id, 'Lançamento')),
        };
      }),
  };
}
