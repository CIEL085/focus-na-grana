import { z } from 'zod';

import { leftoverStatus, monthSummary, netWorth, projectedLeftover, walletTotal } from '@/lib/balances';
import { addMonthsToMonth, differenceInCalendarMonths, financialMonthOf } from '@/lib/dates';
import { expenseTotalsByCategory, projectBalance, upcomingBills } from '@/lib/projection';

import type { CashFlowPoint, CategorySpending, MonthOverview, ReportsService } from '../types';
import { readState, run, today } from './store';
import { assertMonth, parseInput } from './util';

const percent = z.number().min(0, { error: 'Corte entre 0 e 100%.' }).max(100, { error: 'Corte entre 0 e 100%.' });
const extraCents = z
  .int({ error: 'Informe o valor em centavos (número inteiro).' })
  .min(0, { error: 'O valor não pode ser negativo.' });
/** O cenário vem da tela: corte NaN ou valor fracionado estragaria todos os saldos da projeção. */
const projectionScenarioSchema = z.object({
  cortePorCategoria: z.record(z.string(), percent).optional(),
  rendaExtraMensal: extraCents.optional(),
  aporteExtraMensal: extraCents.optional(),
});

/** Até quantos meses à frente a projeção vai (o resumo de meses além disso fica sem sobra). */
const MAX_PROJECTION_MONTHS = 60;

export function createReportsService(): ReportsService {
  return {
    monthOverview: (month) =>
      run((): MonthOverview => {
        assertMonth(month);
        const state = readState();
        const startDay = state.settings.monthStartDay;
        const summary = monthSummary(month, state, today(), startDay);
        const wallet = walletTotal(state.accounts, state);
        // Mês passado não tem sobra a prever; mês futuro parte da carteira projetada no fim do mês anterior.
        const ahead = differenceInCalendarMonths(month, financialMonthOf(today(), startDay));
        const monthWallet =
          ahead === 0
            ? wallet
            : ahead < 0 || ahead > MAX_PROJECTION_MONTHS
              ? null
              : (projectBalance(state, { today: today(), months: ahead, startDay }).points[ahead - 1]?.balance ?? null);
        const leftover = monthWallet === null ? null : projectedLeftover(monthWallet, summary);
        return {
          ...summary,
          wallet,
          monthWallet,
          leftover,
          leftoverStatus: leftover === null ? null : leftoverStatus(leftover, summary.expenses.total),
          netWorth: netWorth(state, today()),
        };
      }),

    cashFlow: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        const state = readState();
        const count = Math.max(1, Math.min(60, Math.trunc(months)));
        return Array.from({ length: count }, (_, i): CashFlowPoint => {
          const month = addMonthsToMonth(endMonth, i - (count - 1));
          const summary = monthSummary(month, state, today(), state.settings.monthStartDay);
          return { month, income: summary.income.total, expenses: summary.expenses.total, balance: summary.balance };
        });
      }),

    netWorth: () => run(() => netWorth(readState(), today())),

    projection: (months, scenario) =>
      run(() => {
        if (scenario !== undefined) parseInput(projectionScenarioSchema, scenario);
        const state = readState();
        return projectBalance(state, {
          today: today(),
          startDay: state.settings.monthStartDay,
          months: Math.min(MAX_PROJECTION_MONTHS, months),
          scenario,
        });
      }),

    categorySpending: (endMonth, months = 6) =>
      run(() => {
        assertMonth(endMonth);
        const state = readState();
        const count = Math.max(1, Math.min(60, Math.trunc(months)));
        const list = Array.from({ length: count }, (_, i) => addMonthsToMonth(endMonth, i - (count - 1)));
        const byId = new Map(state.categories.map((c) => [c.id, c]));
        const categories = [...expenseTotalsByCategory(state, list, state.settings.monthStartDay)]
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
