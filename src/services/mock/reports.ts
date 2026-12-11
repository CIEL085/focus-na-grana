import { leftoverStatus, monthSummary, netWorth, projectedLeftover, walletTotal } from '@/lib/balances';
import { addMonthsToMonth } from '@/lib/dates';
import { expenseTotalsByCategory, projectBalance, upcomingBills } from '@/lib/projection';

import type { CashFlowPoint, CategorySpending, MonthOverview, ReportsService } from '../types';
import { readState, run, today } from './store';
import { assertMonth } from './util';

export function createReportsService(): ReportsService {
  return {
    monthOverview: (month) =>
      run((): MonthOverview => {
        assertMonth(month);
        const state = readState();
        const summary = monthSummary(month, state, today());
        const wallet = walletTotal(state.accounts, state);
        const leftover = projectedLeftover(wallet, summary);
        return {
          ...summary,
          wallet,
          leftover,
          leftoverStatus: leftoverStatus(leftover, summary.expenses.total),
          netWorth: netWorth(state),
        };
      }),

    cashFlow: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        const state = readState();
        const count = Math.max(1, Math.min(60, Math.trunc(months)));
        return Array.from({ length: count }, (_, i): CashFlowPoint => {
          const month = addMonthsToMonth(endMonth, i - (count - 1));
          const summary = monthSummary(month, state, today());
          return { month, income: summary.income.total, expenses: summary.expenses.total, balance: summary.balance };
        });
      }),

    netWorth: () => run(() => netWorth(readState())),

    projection: (months, scenario) =>
      run(() => projectBalance(readState(), { today: today(), months: Math.min(60, months), scenario })),

    categorySpending: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        const state = readState();
        const count = Math.max(1, Math.min(60, Math.trunc(months)));
        const list = Array.from({ length: count }, (_, i) => addMonthsToMonth(endMonth, i - (count - 1)));
        const byId = new Map(state.categories.map((c) => [c.id, c]));
        const categories = [...expenseTotalsByCategory(state, list)]
          .map(([categoryId, totals]): CategorySpending => {
            const category = byId.get(categoryId);
            return {
              categoryId,
              name: category?.name ?? 'Sem categoria',
              color: category?.color ?? 'var(--text-muted)',
              totals,
            };
          })
          .sort((a, b) => (b.totals.at(-1) ?? 0) - (a.totals.at(-1) ?? 0) || a.name.localeCompare(b.name, 'pt-BR'));
        return { months: list, categories };
      }),

    upcomingBills: (days = 15) => run(() => upcomingBills(readState(), today(), Math.max(0, Math.trunc(days)))),
  };
}
