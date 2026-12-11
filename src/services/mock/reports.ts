import { leftoverStatus, monthSummary, netWorth, projectedLeftover, walletTotal } from '@/lib/balances';
import { addMonthsToMonth, isYearMonth } from '@/lib/dates';

import { ValidationError } from '../errors';
import type { CashFlowPoint, MonthOverview, ReportsService } from '../types';
import { readState, run, today } from './store';

function assertMonth(month: string): void {
  if (!isYearMonth(month)) throw new ValidationError([{ path: 'month', message: 'Mês inválido (use AAAA-MM).' }]);
}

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
  };
}
