import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { getAppCalendar, setAppCalendar } from '@/lib/dates';
import { usePeriod } from '@/stores/period';

import { subscribeToExternalChanges } from '../index';
import { useRefreshOnDayChange, useSettings } from './misc';

/**
 * Passa o fuso e o dia de início do mês das Configurações para `src/lib/dates` (é de lá que `todayISO()` e o mês
 * atual do seletor de período tiram o "hoje"). Quando o valor muda, volta o período para o mês financeiro atual e
 * recarrega as consultas.
 */
function useCalendarSettingsSync(): void {
  const queryClient = useQueryClient();
  const { data } = useSettings();
  const timeZone = data?.timezone;
  const monthStartDay = data?.monthStartDay;
  const applied = useRef(false);
  useEffect(() => {
    if (timeZone === undefined || monthStartDay === undefined) return;
    const before = getAppCalendar();
    const changed = before.timeZone !== timeZone || before.monthStartDay !== monthStartDay;
    setAppCalendar({ timeZone, monthStartDay });
    // Na 1ª leitura o seletor já abriu no mês de calendário: reposiciona no mês financeiro de hoje
    if (changed || !applied.current) usePeriod.getState().resetToCurrentMonth();
    if (changed) void queryClient.invalidateQueries();
    applied.current = true;
  }, [timeZone, monthStartDay, queryClient]);
}

/**
 * Mantém as consultas em dia quando OUTRA aba altera os dados ou quando vira o dia: invalida tudo. Monte uma
 * vez, perto da raiz do app (dentro do `QueryClientProvider`).
 */
export function useExternalDataSync(): void {
  const queryClient = useQueryClient();
  useRefreshOnDayChange();
  useCalendarSettingsSync();
  useEffect(
    () =>
      subscribeToExternalChanges(() => {
        void queryClient.invalidateQueries();
      }),
    [queryClient],
  );
}
