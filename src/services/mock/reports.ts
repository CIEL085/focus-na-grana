import { upcomingBills } from '@/lib/projection';

import { cashFlow, categorySpending, monthOverview, projection, projectionScenarioSchema } from '../shared/compute';
import { netWorth } from '@/lib/balances';
import type { ReportsService } from '../types';
import { assertMonth, parseInput } from '../shared/util';
import { readState, run, today } from './store';

export function createReportsService(): ReportsService {
  return {
    monthOverview: (month) =>
      run(() => {
        assertMonth(month);
        return monthOverview(readState(), month, today());
      }),

    cashFlow: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        return cashFlow(readState(), endMonth, months, today());
      }),

    netWorth: () => run(() => netWorth(readState(), today())),

    projection: (months, scenario) =>
      run(() => {
        if (scenario !== undefined) parseInput(projectionScenarioSchema, scenario);
        return projection(readState(), months, scenario, today());
      }),

    categorySpending: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        return categorySpending(readState(), endMonth, months);
      }),

    upcomingBills: (days = 15) => run(() => upcomingBills(readState(), today(), Math.max(0, Math.trunc(days)))),
  };
}
