import { useEffect, useMemo, useRef } from 'react';

import { todayISO } from '@/lib/dates';
import {
  useCardUsage,
  useCashFlow,
  useCategorySpending,
  useGoalsProgress,
  useInvestments,
  useMonthSummary,
  useProjection,
  useUpcomingBills,
} from '@/services/queries';
import { useMascotStore } from '@/stores/mascot';
import { usePeriod } from '@/stores/period';

import { buildFoxSignals, deriveFoxState, foxSituationTips } from './engine';

/** Mesmos parâmetros do Dashboard, para as consultas saírem do mesmo cache. */
export const ENGINE_FLOW_MONTHS = 6;
export const ENGINE_PROJECTION_MONTHS = 6;
export const ENGINE_BILL_DAYS = 15;

/**
 * Motor do Fox (§5.3) ligado aos dados. Montado uma vez (no FoxSlot), vale para todas as telas: calcula o estado
 * base e as frases sobre a situação do mês selecionado. Só publica com tudo carregado, para não alarmar à toa.
 */
export function MascotEngine(): null {
  const month = usePeriod((s) => s.month);
  const overview = useMonthSummary(month);
  const cashFlow = useCashFlow(month, ENGINE_FLOW_MONTHS);
  const categories = useCategorySpending(month, ENGINE_FLOW_MONTHS);
  const bills = useUpcomingBills(ENGINE_BILL_DAYS);
  const projection = useProjection(ENGINE_PROJECTION_MONTHS);
  const cards = useCardUsage();
  const goals = useGoalsProgress();
  const investments = useInvestments();

  const setDerivedState = useMascotStore((s) => s.setDerivedState);
  const setContextTips = useMascotStore((s) => s.setContextTips);
  const nextTip = useMascotStore((s) => s.nextTip);
  const hasReactionMessage = useMascotStore((s) => Boolean(s.reaction?.message));

  const result = useMemo(() => {
    if (
      !overview.data ||
      !cashFlow.data ||
      !categories.data ||
      !bills.data ||
      !projection.data ||
      !cards.data ||
      !goals.data ||
      !investments.data
    ) {
      return null;
    }
    const signals = buildFoxSignals({
      today: todayISO(),
      month,
      overview: overview.data,
      cashFlow: cashFlow.data,
      bills: bills.data,
      firstNegativeMonth: projection.data.firstNegativeMonth,
      cards: cards.data,
      categories: categories.data.categories,
      goals: goals.data,
      investments: investments.data,
    });
    return { state: deriveFoxState(signals), tips: foxSituationTips(signals) };
  }, [
    month,
    overview.data,
    cashFlow.data,
    categories.data,
    bills.data,
    projection.data,
    cards.data,
    goals.data,
    investments.data,
  ]);

  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (!result) return;
    setDerivedState(result.state);
    setContextTips(result.tips);
    // Estado novo: troca a frase, mas sem atropelar a saudação ou uma reação com mensagem (espera ela acabar)
    if (hasReactionMessage || announced.current === result.state) return;
    announced.current = result.state;
    nextTip({ force: true });
  }, [result, hasReactionMessage, setDerivedState, setContextTips, nextTip]);

  return null;
}
