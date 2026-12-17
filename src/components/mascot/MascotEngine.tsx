import { useEffect, useMemo, useRef } from 'react';

import { foxSpeech, unreadFoxMessages } from '@/features/automations/automations-view';
import { fireConfetti } from '@/features/goals/celebrate';
import { milestoneMessage } from '@/features/goals/goals-view';
import { todayISO } from '@/lib/dates';
import {
  useCardUsage,
  useCashFlow,
  useCategorySpending,
  useFoxMessages,
  useGoalsProgress,
  useInvestments,
  useMonthSummary,
  useProjection,
  useUpcomingBills,
} from '@/services/queries';
import { useMascotStore } from '@/stores/mascot';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import {
  buildFoxSignals,
  deriveFoxState,
  foxSituationTips,
  goalMilestoneSnapshot,
  linkedGoalAchievements,
  type GoalMilestoneSnapshot,
} from './engine';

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
  // Dicas por IA geradas no servidor (vazio no modo demonstração): o Fox fala as que ainda não foram lidas
  const foxMessages = useFoxMessages();

  const setDerivedState = useMascotStore((s) => s.setDerivedState);
  const setContextTips = useMascotStore((s) => s.setContextTips);
  const nextTip = useMascotStore((s) => s.nextTip);
  const hasReactionMessage = useMascotStore((s) => Boolean(s.reaction?.message));
  const reactTo = useMascotStore((s) => s.reactTo);
  const reduced = useReducedMotionEffective();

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
    const aiTips = unreadFoxMessages(foxMessages.data).map((m) => foxSpeech(m));
    return { state: deriveFoxState(signals), tips: [...foxSituationTips(signals), ...aiTips] };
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
    foxMessages.data,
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

  // Metas vinculadas avançam sem aporte (parcela paga, investimento que rende): os marcos são vistos aqui
  const milestones = useRef<GoalMilestoneSnapshot | null>(null);
  useEffect(() => {
    if (!goals.data) return;
    const achievements = linkedGoalAchievements(milestones.current, goals.data);
    milestones.current = goalMilestoneSnapshot(goals.data);
    const top = achievements.find((a) => a.completed) ?? achievements[0];
    const message = top ? milestoneMessage(top.name, top.reached, top.completed) : null;
    if (!top || !message) return;
    reactTo('celebrate', message, 6000);
    if (!reduced) void fireConfetti(top.completed);
  }, [goals.data, reactTo, reduced]);

  return null;
}
