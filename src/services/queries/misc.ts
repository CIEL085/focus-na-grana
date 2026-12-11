/** Dicas, configurações e relatórios (resumo do mês, fluxo, patrimônio). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ProjectionScenario } from '@/lib/projection';
import type { YearMonth } from '@/types/entities';
import type { SettingsUpdate } from '@/types/schemas';

import { services } from '../index';
import type { TipFilters } from '../types';
import { queryKeys } from './keys';
import { requireId } from './util';

export function useTips(filters?: TipFilters) {
  return useQuery({ queryKey: queryKeys.tips.list(filters), queryFn: () => services.tips.list(filters) });
}

export function useTip(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.tips.detail(id ?? ''),
    queryFn: () => services.tips.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useSettings() {
  return useQuery({ queryKey: queryKeys.settings.detail, queryFn: () => services.settings.get() });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsUpdate) => services.settings.update(patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.settings.all }),
  });
}

/** Cópia completa dos dados para exportar (sob demanda: só busca quando a pessoa pede). */
export function useExportData() {
  return useMutation({ mutationFn: () => services.data.exportAll() });
}

/**
 * Painel "Carteira × Despesas" do mês: receitas, despesas pagas/a pagar (com faturas que vencem no mês),
 * carteira, sobra prevista com semáforo e patrimônio.
 */
export function useMonthSummary(month: YearMonth) {
  return useQuery({ queryKey: queryKeys.reports.month(month), queryFn: () => services.reports.monthOverview(month) });
}

/** Receitas × despesas dos últimos `months` meses até `endMonth`. */
export function useCashFlow(endMonth: YearMonth, months = 6) {
  return useQuery({
    queryKey: queryKeys.reports.cashFlow(endMonth, months),
    queryFn: () => services.reports.cashFlow(endMonth, months),
  });
}

export function useNetWorth() {
  return useQuery({ queryKey: queryKeys.reports.netWorth, queryFn: () => services.reports.netWorth() });
}

/** Saldo projetado para os próximos `months` meses a partir do mês atual (com cenário do simulador, se houver). */
export function useProjection(months = 6, scenario?: ProjectionScenario) {
  return useQuery({
    queryKey: queryKeys.reports.projection(months, scenario),
    queryFn: () => services.reports.projection(months, scenario),
  });
}

/**
 * Igual a `useProjection`, mas mantém o resultado anterior enquanto o novo cenário calcula (o gráfico do
 * simulador anima de uma linha para a outra em vez de piscar o carregando).
 */
export function useProjectionScenario(months: number, scenario: ProjectionScenario | undefined) {
  return useQuery({
    queryKey: queryKeys.reports.projection(months, scenario),
    queryFn: () => services.reports.projection(months, scenario),
    placeholderData: keepPreviousData,
  });
}

/** Despesas por categoria nos `months` meses até `endMonth`. */
export function useCategorySpending(endMonth: YearMonth, months = 6) {
  return useQuery({
    queryKey: queryKeys.reports.categorySpending(endMonth, months),
    queryFn: () => services.reports.categorySpending(endMonth, months),
  });
}

/** Contas e faturas atrasadas e as que vencem nos próximos `days` dias. */
export function useUpcomingBills(days = 15) {
  return useQuery({
    queryKey: queryKeys.reports.upcomingBills(days),
    queryFn: () => services.reports.upcomingBills(days),
  });
}
