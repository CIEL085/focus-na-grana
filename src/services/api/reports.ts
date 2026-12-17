import { netWorth } from '@/lib/balances';
import { upcomingBills } from '@/lib/projection';

import { cashFlow, categorySpending, monthOverview, projection, projectionScenarioSchema } from '../shared/compute';
import { assertMonth, parseInput } from '../shared/util';
import type { ReportsService } from '../types';
import type { ApiContext } from './util';

/** Relatórios = os mesmos cálculos de `src/lib` do mock, em cima de um retrato dos dados (docs/fase-2/BANCO.md §3.1). */
export function createReportsService(ctx: ApiContext): ReportsService {
  return {
    monthOverview: async (month) => {
      assertMonth(month);
      return monthOverview(await ctx.load(), month, ctx.today());
    },

    cashFlow: async (endMonth, months = 6) => {
      assertMonth(endMonth);
      return cashFlow(await ctx.load(), endMonth, months, ctx.today());
    },

    netWorth: async () => netWorth(await ctx.load(), ctx.today()),

    projection: async (months, scenario) => {
      if (scenario !== undefined) parseInput(projectionScenarioSchema, scenario);
      return projection(await ctx.load(), months, scenario, ctx.today());
    },

    categorySpending: async (endMonth, months = 6) => {
      assertMonth(endMonth);
      return categorySpending(await ctx.load(), endMonth, months);
    },

    upcomingBills: async (days = 15) => upcomingBills(await ctx.load(), ctx.today(), Math.max(0, Math.trunc(days))),
  };
}
