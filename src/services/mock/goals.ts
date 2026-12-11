import { addMonthsToMonth, dateInMonth, monthOf } from '@/lib/dates';
import {
  goalCurrentAmount,
  goalProgress,
  goalStatus,
  goalTargetAmount,
  milestonesReached,
  monthlyNeeded,
  newlyReachedMilestones,
} from '@/lib/goals';
import type { AppData, Goal, GoalContribution, IsoDate } from '@/types/entities';
import { goalContributionInputSchema, goalInputSchema, goalUpdateSchema, type GoalInput } from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { AddContributionResult, GoalProgress, GoalsService } from '../types';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput, replaceById } from './util';

const DEFAULT_MILESTONES = [25, 50, 75, 100];

const byPriority = (a: Goal, b: Goal): number => a.priority - b.priority || a.name.localeCompare(b.name, 'pt-BR');
const normalizeMilestones = (values: readonly number[] | undefined): number[] =>
  values === undefined || values.length === 0 ? [...DEFAULT_MILESTONES] : [...new Set(values)].sort((a, b) => a - b);

/**
 * Status que o app mostra: meta ativa/concluída segue o progresso (atingiu o alvo = concluída; senão ativa);
 * pausada e arquivada são decisão da pessoa e não mudam sozinhas. Usado em get, list e nas transições,
 * para todos concordarem.
 */
function withEffectiveStatus(goal: Goal, pace: GoalProgress['pace']): Goal {
  if (goal.status !== 'active' && goal.status !== 'done') return goal;
  const status = pace === 'done' ? 'done' : 'active';
  return status === goal.status ? goal : { ...goal, status };
}

const effectiveGoal = (state: AppData, goal: Goal): Goal => progressOf(state, goal).goal;

function progressOf(state: AppData, goal: Goal): GoalProgress {
  const ctx = { contributions: state.goalContributions, investments: state.investments, debts: state.debts };
  const current = goalCurrentAmount(goal, ctx);
  const target = goalTargetAmount(goal, state.debts);
  const pace = goalStatus(goal, current, target, today());
  const lastContributionDate = state.goalContributions
    .filter((c) => c.goalId === goal.id)
    .reduce<IsoDate | undefined>((last, c) => (last === undefined || c.date > last ? c.date : last), undefined);
  return {
    goal: withEffectiveStatus(goal, pace),
    current,
    target,
    progress: goalProgress(current, target),
    monthlyNeeded: monthlyNeeded(goal, current, target, today()),
    pace,
    milestonesReached: milestonesReached(goal.milestones, current, target),
    ...(lastContributionDate !== undefined && { lastContributionDate }),
  };
}

/** O que as regras de negócio (schema) precisam ver de uma meta já montada. */
function asInput(goal: Goal): GoalInput {
  return {
    name: goal.name,
    targetAmount: goal.targetAmount,
    initialAmount: goal.initialAmount,
    deadline: goal.deadline,
    createdAt: goal.createdAt,
    kind: goal.kind,
    icon: goal.icon,
    color: goal.color,
    ...(goal.cover !== undefined && { cover: goal.cover }),
    description: goal.description,
    fundingMode: goal.fundingMode,
    ...(goal.monthlyContribution !== undefined && { monthlyContribution: goal.monthlyContribution }),
    ...(goal.linkedInvestmentIds !== undefined && { linkedInvestmentIds: goal.linkedInvestmentIds }),
    ...(goal.linkedDebtId !== undefined && { linkedDebtId: goal.linkedDebtId }),
    milestones: goal.milestones,
    priority: goal.priority,
    status: goal.status,
  };
}

function assertLinks(state: AppData, goal: Goal): void {
  for (const id of goal.linkedInvestmentIds ?? []) {
    if (!state.investments.some((i) => i.id === id)) {
      throw new ValidationError([{ path: 'linkedInvestmentIds', message: 'Investimento não encontrado.' }]);
    }
  }
  if (goal.linkedDebtId !== undefined && !state.debts.some((d) => d.id === goal.linkedDebtId)) {
    throw new ValidationError([{ path: 'linkedDebtId', message: 'Dívida não encontrada.' }]);
  }
  if (goal.linkedDebtId !== undefined) {
    const debt = state.debts.find((d) => d.id === goal.linkedDebtId);
    if (debt && (debt.type === 'recurring' || debt.installmentsTotal < 1)) {
      throw new ValidationError([
        { path: 'linkedDebtId', message: 'Escolha uma dívida com número de parcelas definido.' },
      ]);
    }
  }
  if (goal.deadline < goal.createdAt) {
    throw new ValidationError([{ path: 'deadline', message: 'O prazo não pode ser antes da criação da meta.' }]);
  }
}

/** Para `linkedDebt` o alvo acompanha a dívida; os campos de outros modos não se aplicam. */
function cleanForMode(state: AppData, goal: Goal): Goal {
  let next = goal;
  if (goal.fundingMode !== 'monthly') next = omitKey(next, 'monthlyContribution');
  if (goal.fundingMode !== 'linkedInvestments') next = omitKey(next, 'linkedInvestmentIds');
  if (goal.fundingMode !== 'linkedDebt') next = omitKey(next, 'linkedDebtId');
  if (goal.fundingMode === 'linkedDebt') {
    const debt = state.debts.find((d) => d.id === goal.linkedDebtId);
    if (debt) next = { ...next, targetAmount: debt.installmentsTotal * debt.installmentAmount };
  }
  return next;
}

const isLinked = (goal: Goal): boolean => goal.fundingMode === 'linkedInvestments' || goal.fundingMode === 'linkedDebt';

/** A meta passou a ser vinculada ou trocou o vínculo (aí o ponto de partida do status precisa ser refeito). */
function linkChanged(before: Goal, after: Goal): boolean {
  if (!isLinked(after)) return false;
  const ids = (g: Goal) => [...(g.linkedInvestmentIds ?? [])].sort().join(',');
  return (
    before.fundingMode !== after.fundingMode || ids(before) !== ids(after) || before.linkedDebtId !== after.linkedDebtId
  );
}

/**
 * Meta vinculada já nasce com progresso (valor dos investimentos, parcelas pagas): esse valor vira o
 * `initialAmount`, o ponto de partida da reta do status. Sem isso ela aparece "adiantada" sem um real novo.
 */
function withLinkBaseline(state: AppData, goal: Goal): Goal {
  if (!isLinked(goal)) return goal;
  const ctx = { contributions: state.goalContributions, investments: state.investments, debts: state.debts };
  return { ...goal, initialAmount: goalCurrentAmount(goal, ctx) };
}

export function createGoalsService(): GoalsService {
  const setStatus = (
    id: string,
    allowedFrom: readonly Goal['status'][],
    status: Goal['status'],
    message: string,
  ): Goal => {
    const state = readState();
    const goal = findById(state.goals, id, 'Meta');
    if (!allowedFrom.includes(effectiveGoal(state, goal).status)) throw new ConflictError(message);
    const next: Goal = { ...goal, status };
    writeState({ ...state, goals: replaceById(state.goals, next) });
    return next;
  };

  return {
    list: (options) =>
      run(() => {
        const state = readState();
        return state.goals
          .filter((g) => options?.includeArchived === true || g.status !== 'archived')
          .sort(byPriority)
          .map((g) => effectiveGoal(state, g));
      }),

    listWithProgress: (options) =>
      run(() => {
        const state = readState();
        return state.goals
          .filter((g) => options?.includeArchived === true || g.status !== 'archived')
          .sort(byPriority)
          .map((g) => progressOf(state, g));
      }),

    get: (id) =>
      run(() => {
        const state = readState();
        return progressOf(state, findById(state.goals, id, 'Meta'));
      }),

    create: (input) =>
      run(() => {
        const data = parseInput(goalInputSchema, input);
        const state = readState();
        const draft: Goal = {
          id: newId(),
          name: data.name,
          targetAmount: data.targetAmount,
          initialAmount: data.initialAmount ?? 0,
          deadline: data.deadline,
          createdAt: data.createdAt ?? today(),
          kind: data.kind,
          icon: data.icon,
          color: data.color,
          ...(data.cover !== undefined && { cover: data.cover }),
          description: data.description ?? '',
          fundingMode: data.fundingMode,
          ...(data.monthlyContribution !== undefined && { monthlyContribution: data.monthlyContribution }),
          ...(data.linkedInvestmentIds !== undefined && { linkedInvestmentIds: data.linkedInvestmentIds }),
          ...(data.linkedDebtId !== undefined && { linkedDebtId: data.linkedDebtId }),
          milestones: normalizeMilestones(data.milestones),
          priority: data.priority ?? Math.max(0, ...state.goals.map((g) => g.priority)) + 1,
          status: data.status ?? 'active',
        };
        const clean = cleanForMode(state, draft);
        assertLinks(state, clean);
        const goal = withLinkBaseline(state, clean);
        const next: AppData = { ...state, goals: [...state.goals, goal] };
        writeState(next);
        return effectiveGoal(next, goal);
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(goalUpdateSchema, patch);
        const state = readState();
        const saved = findById(state.goals, id, 'Meta');
        const merged = applyPatch(saved, data);
        parseInput(goalInputSchema, asInput(merged));
        // Limpa antes de validar: vínculo que sobrou de outro modo não deve travar a edição.
        const clean = cleanForMode(state, { ...merged, milestones: normalizeMilestones(merged.milestones) });
        assertLinks(state, clean);
        const goal = linkChanged(saved, clean) ? withLinkBaseline(state, clean) : clean;
        // Se o alvo subiu depois de concluída, ela volta a ficar ativa.
        const view = progressOf({ ...state, goals: replaceById(state.goals, goal) }, goal);
        const status = goal.status === 'done' && view.current < view.target ? 'active' : goal.status;
        const final: Goal = { ...goal, status };
        const next: AppData = { ...state, goals: replaceById(state.goals, final) };
        writeState(next);
        return effectiveGoal(next, final);
      }),

    addContribution: (input) =>
      run((): AddContributionResult => {
        const data = parseInput(goalContributionInputSchema, input);
        const state = readState();
        const goal = findById(state.goals, data.goalId, 'Meta');
        if (goal.fundingMode !== 'manual' && goal.fundingMode !== 'monthly') {
          throw new ConflictError(
            'Esta meta é alimentada pelos investimentos ou pela dívida vinculada, não por aportes.',
          );
        }
        if (effectiveGoal(state, goal).status !== 'active') {
          throw new ConflictError('Só metas ativas recebem aportes.');
        }
        const contributionDate = data.date ?? today();
        if (contributionDate > today()) {
          throw new ValidationError([
            { path: 'date', message: 'A data do aporte não pode ser futura: registre quando ele acontecer.' },
          ]);
        }

        const before = progressOf(state, goal);
        const contribution: GoalContribution = {
          id: newId(),
          goalId: goal.id,
          amount: data.amount,
          date: contributionDate,
          ...(data.note !== undefined && data.note !== '' && { note: data.note }),
        };
        const withContribution: AppData = { ...state, goalContributions: [...state.goalContributions, contribution] };
        const after = progressOf(withContribution, goal);
        const completed = before.current < before.target && after.current >= after.target;
        const savedGoal: Goal = completed ? { ...goal, status: 'done' } : goal;
        const next: AppData = completed
          ? { ...withContribution, goals: replaceById(withContribution.goals, savedGoal) }
          : withContribution;
        writeState(next);
        return {
          contribution,
          goal: progressOf(next, savedGoal),
          newMilestones: newlyReachedMilestones(goal.milestones, before.current, after.current, after.target),
          completed,
        };
      }),

    listContributions: (goalId) =>
      run(() => {
        const state = readState();
        findById(state.goals, goalId, 'Meta');
        return state.goalContributions
          .filter((c) => c.goalId === goalId)
          .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
      }),

    pause: (id) => run(() => setStatus(id, ['active'], 'paused', 'Só metas ativas podem ser pausadas.')),

    resume: (id) =>
      run(() => {
        const state = readState();
        const goal = findById(state.goals, id, 'Meta');
        if (goal.status !== 'paused' && goal.status !== 'archived') throw new ConflictError('Esta meta já está ativa.');
        // Os vínculos podem ter sumido enquanto estava pausada/arquivada (dívida ou investimento removidos).
        parseInput(goalInputSchema, asInput(goal));
        assertLinks(state, goal);
        const reached = progressOf(state, goal).pace === 'done';
        const next: Goal = { ...goal, status: reached ? 'done' : 'active' };
        writeState({ ...state, goals: replaceById(state.goals, next) });
        return next;
      }),

    archive: (id) => run(() => setStatus(id, ['active', 'paused', 'done'], 'archived', 'Esta meta já está arquivada.')),

    reorder: (orderedIds) =>
      run(() => {
        const state = readState();
        for (const id of orderedIds) findById(state.goals, id, 'Meta');
        const listed = new Set(orderedIds);
        const rest = [...state.goals].sort(byPriority).filter((g) => !listed.has(g.id));
        const position = new Map([...orderedIds, ...rest.map((g) => g.id)].map((id, index) => [id, index + 1]));
        const goals = state.goals.map((g) => ({ ...g, priority: position.get(g.id) ?? g.priority }));
        writeState({ ...state, goals });
        return [...goals].sort(byPriority);
      }),

    duplicate: (id) =>
      run(() => {
        const state = readState();
        const goal = findById(state.goals, id, 'Meta');
        const now = today();
        const deadline =
          goal.deadline >= now
            ? goal.deadline
            : dateInMonth(addMonthsToMonth(monthOf(now), 12), Number(goal.deadline.slice(8, 10)));
        const linked = goal.fundingMode === 'linkedInvestments' || goal.fundingMode === 'linkedDebt';
        const draft: Goal = {
          ...goal,
          id: newId(),
          // O nome tem no máximo 60 caracteres: corta o original para o sufixo caber.
          name: `${goal.name.slice(0, 52).trimEnd()} (cópia)`,
          initialAmount: 0,
          createdAt: now,
          deadline,
          priority: Math.max(0, ...state.goals.map((g) => g.priority)) + 1,
          status: 'active',
          // Vínculo traria o progresso junto: a cópia de meta vinculada vira manual, com o mesmo alvo e progresso zero.
          ...(linked && { fundingMode: 'manual' as const, targetAmount: progressOf(state, goal).target }),
        };
        const copy = cleanForMode(state, draft);
        writeState({ ...state, goals: [...state.goals, copy] });
        return copy;
      }),
  };
}
