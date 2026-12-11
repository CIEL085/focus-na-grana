/**
 * Cálculos das metas (docs/CONTRATOS.md):
 * - Ritmo: `guarde por mês = ceil((alvo − atual) / meses restantes)`,
 *   `meses restantes = max(1, meses de calendário entre o mês atual e o mês do prazo)`.
 * - Status: concluída se atual ≥ alvo; senão compara com a reta que vai de `initialAmount` (em `createdAt`)
 *   até o alvo (em `deadline`): atrasada se < 95% do esperado, adiantada se > 105%, senão no ritmo.
 *   Nas metas vinculadas, `initialAmount` é o valor do vínculo no dia da criação (o serviço grava).
 * - Meta vinculada: `linkedInvestments` → atual = soma do `currentAmount` dos investimentos vinculados;
 *   `linkedDebt` → alvo = `installmentsTotal × installmentAmount`, atual = `installmentsPaid × installmentAmount`.
 * - `manual` e `monthly` → atual = `initialAmount` + soma dos aportes registrados (os automáticos do modo
 *   `monthly` viram `GoalContribution` quando acontecem; `monthlyContribution` é só o valor previsto).
 */
import type { Cents, Debt, Goal, GoalContribution, Investment, IsoDate } from '@/types/entities';

import { differenceInCalendarMonths, differenceInDays, monthOf, todayISO } from './dates';

export interface GoalContext {
  contributions: readonly GoalContribution[];
  investments: readonly Investment[];
  debts: readonly Debt[];
}

export type GoalPace = 'onTrack' | 'behind' | 'ahead' | 'done';

type TargetFields = Pick<Goal, 'fundingMode' | 'targetAmount' | 'linkedDebtId'>;
type CurrentFields = TargetFields & Pick<Goal, 'id' | 'initialAmount' | 'linkedInvestmentIds'>;

/** Valor-alvo efetivo: para `linkedDebt` vem da dívida. */
export function goalTargetAmount(goal: TargetFields, debts: readonly Debt[]): Cents {
  if (goal.fundingMode === 'linkedDebt') {
    const debt = debts.find((d) => d.id === goal.linkedDebtId);
    return debt ? debt.installmentsTotal * debt.installmentAmount : goal.targetAmount;
  }
  return goal.targetAmount;
}

/** Valor atual (progresso em centavos) conforme a forma de alimentação da meta. */
export function goalCurrentAmount(goal: CurrentFields, ctx: GoalContext): Cents {
  switch (goal.fundingMode) {
    case 'manual':
    case 'monthly':
      return (
        goal.initialAmount + ctx.contributions.filter((c) => c.goalId === goal.id).reduce((sum, c) => sum + c.amount, 0)
      );
    case 'linkedInvestments': {
      const ids = new Set(goal.linkedInvestmentIds ?? []);
      return ctx.investments.filter((i) => ids.has(i.id)).reduce((sum, i) => sum + i.currentAmount, 0);
    }
    case 'linkedDebt': {
      const debt = ctx.debts.find((d) => d.id === goal.linkedDebtId);
      return debt ? debt.installmentsPaid * debt.installmentAmount : 0;
    }
  }
}

/** Progresso de 0 a 1 (limitado). */
export function goalProgress(current: Cents, target: Cents): number {
  if (target <= 0) return 1;
  return Math.min(1, Math.max(0, current / target));
}

/** Quanto guardar por mês para chegar no prazo (nunca negativo). */
export function monthlyNeeded(
  goal: Pick<Goal, 'deadline'>,
  current: Cents,
  target: Cents,
  today: IsoDate = todayISO(),
): Cents {
  const remaining = Math.max(0, target - current);
  const months = Math.max(1, differenceInCalendarMonths(monthOf(goal.deadline), monthOf(today)));
  return Math.ceil(remaining / months);
}

/** Status da meta: concluída / atrasada / adiantada / no ritmo. */
export function goalStatus(
  goal: Pick<Goal, 'createdAt' | 'deadline' | 'initialAmount'>,
  current: Cents,
  target: Cents,
  today: IsoDate = todayISO(),
): GoalPace {
  if (current >= target) return 'done';

  let total = differenceInDays(goal.deadline, goal.createdAt);
  let elapsed = differenceInDays(today, goal.createdAt);
  if (total <= 0) {
    // Prazo no mesmo dia (ou antes) da criação: o esperado já é 100%.
    total = 1;
    elapsed = 1;
  }
  elapsed = Math.min(Math.max(elapsed, 0), total);

  // esperado = initial + (alvo − initial) × elapsed/total, comparado só com inteiros (tudo × total)
  const initial = Math.min(goal.initialAmount, target);
  const lhs = current * 100 * total;
  const expected = initial * total + (target - initial) * elapsed;
  if (lhs < 95 * expected) return 'behind';
  if (lhs > 105 * expected) return 'ahead';
  return 'onTrack';
}

/** Marcos (percentuais) já alcançados, em ordem crescente. */
export function milestonesReached(milestones: readonly number[], current: Cents, target: Cents): number[] {
  if (target <= 0) return [...milestones].sort((a, b) => a - b);
  return milestones.filter((m) => current * 100 >= m * target).sort((a, b) => a - b);
}

/** Marcos que ficaram para trás ao passar de `before` para `after` (para o Fox reagir). */
export function newlyReachedMilestones(
  milestones: readonly number[],
  before: Cents,
  after: Cents,
  target: Cents,
): number[] {
  const already = new Set(milestonesReached(milestones, before, target));
  return milestonesReached(milestones, after, target).filter((m) => !already.has(m));
}
