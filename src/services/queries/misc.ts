/** Dicas, configurações e relatórios (resumo do mês, fluxo, patrimônio). */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { todayISO } from '@/lib/dates';
import type { ProjectionScenario } from '@/lib/projection';
import type { AppData, IsoDate, YearMonth } from '@/types/entities';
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
    // Dia de início do mês e fuso mudam resumo, projeção, atrasos e o "hoje" de tudo: recarrega todas as consultas.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Cópia completa dos dados para exportar (sob demanda: só busca quando a pessoa pede). */
export function useExportData() {
  return useMutation({ mutationFn: () => services.data.exportAll() });
}

/** Importa os dados de um `AppData` (ex.: os do navegador) para a conta. Só funciona numa conta vazia. */
export function useImportAppData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: AppData) => services.data.importAppData(data),
    // Muda tudo (contas, lançamentos, metas...): invalida o cache inteiro.
    onSuccess: () => queryClient.invalidateQueries(),
  });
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

/**
 * Chama `onChange` quando a data local muda (virada da meia-noite): confere a cada minuto e quando a pessoa
 * volta para a janela ou para a aba. Devolve a função que para de observar.
 */
export function watchLocalDate(
  onChange: () => void,
  options: { window: EventTarget; document: EventTarget; today?: () => IsoDate; intervalMs?: number },
): () => void {
  const today = options.today ?? (() => todayISO());
  let current = today();
  const check = () => {
    const next = today();
    if (next === current) return;
    current = next;
    onChange();
  };
  const timer = setInterval(check, options.intervalMs ?? 60_000);
  options.window.addEventListener('focus', check);
  options.document.addEventListener('visibilitychange', check);
  return () => {
    clearInterval(timer);
    options.window.removeEventListener('focus', check);
    options.document.removeEventListener('visibilitychange', check);
  };
}

/**
 * Virou o dia: vencimentos, atrasos, resumo do mês, projeção e o motor do Fox dependem de "hoje", então
 * tudo é recarregado (só as consultas em uso buscam de novo). Monte uma vez, perto da raiz.
 */
export function useRefreshOnDayChange(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      watchLocalDate(
        () => {
          void queryClient.invalidateQueries();
        },
        { window, document },
      ),
    [queryClient],
  );
}

/** Contas e faturas atrasadas e as que vencem nos próximos `days` dias. */
export function useUpcomingBills(days = 15) {
  return useQuery({
    queryKey: queryKeys.reports.upcomingBills(days),
    queryFn: () => services.reports.upcomingBills(days),
  });
}
