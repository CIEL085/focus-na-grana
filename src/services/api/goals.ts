import { newlyReachedMilestones } from '@/lib/goals';
import type { AppData, Goal } from '@/types/entities';
import { goalContributionInputSchema, goalInputSchema, goalUpdateSchema } from '@/types/schemas';

import { NotFoundError } from '../errors';
import { goalProgressOf } from '../shared/compute';
import { parseInput, withoutUndefined } from '../shared/util';
import type { AddContributionResult, GoalsService } from '../types';
import { COLUMNS, toGoal, toGoalContribution, type GoalContributionRow, type GoalRow } from './mappers';
import { requireUuid, rpc, selectById, toColumns, unwrap, type ApiContext } from './util';

const PARTS = ['goals', 'goalContributions', 'investments', 'debts'] as const;
const byPriority = (a: Goal, b: Goal): number => a.priority - b.priority || a.name.localeCompare(b.name, 'pt-BR');

/** Chaves do `p_goal`/`p_patch` das RPCs (as colunas de `goals`; `createdAt` vira `start_date`). */
const toPayload = (data: object): Record<string, unknown> => withoutUndefined(toColumns(data, COLUMNS.goal));

export function createGoalsService(ctx: ApiContext): GoalsService {
  const loadState = (): Promise<AppData> => ctx.load(PARTS);
  const findGoal = (state: AppData, id: string): Goal => {
    const goal = state.goals.find((g) => g.id === id);
    if (!goal) throw new NotFoundError('Meta');
    return goal;
  };
  const progressList = async (includeArchived?: boolean) => {
    const state = await loadState();
    return state.goals
      .filter((g) => includeArchived === true || g.status !== 'archived')
      .sort(byPriority)
      .map((g) => goalProgressOf(state, g, ctx.today()));
  };
  /** Meta devolvida pelas RPCs (já traz o status efetivo). */
  const fromRpc = (row: GoalRow): Goal => toGoal(row);

  return {
    list: async (options) => (await progressList(options?.includeArchived)).map((p) => p.goal),

    listWithProgress: (options) => progressList(options?.includeArchived),

    get: async (id) => {
      const state = await loadState();
      return goalProgressOf(state, findGoal(state, id), ctx.today());
    },

    create: async (input) => {
      const data = parseInput(goalInputSchema, input);
      const row = await ctx.write(() =>
        rpc<GoalRow>(ctx, 'create_goal', {
          p_goal: { ...toPayload(data), start_date: data.createdAt ?? ctx.today() },
        }),
      );
      return fromRpc(row);
    },

    update: async (id, patch) => {
      const data = parseInput(goalUpdateSchema, patch);
      requireUuid(id, 'Meta');
      return fromRpc(await ctx.write(() => rpc<GoalRow>(ctx, 'update_goal', { p_id: id, p_patch: toPayload(data) })));
    },

    addContribution: async (input) => {
      const data = parseInput(goalContributionInputSchema, input);
      requireUuid(data.goalId, 'Meta');
      const result = await ctx.write(() =>
        rpc<{
          contribution: GoalContributionRow;
          goal: GoalRow;
          before_current: number;
          after_current: number;
          target: number;
          completed: boolean;
        }>(ctx, 'add_goal_contribution', {
          p_goal_id: data.goalId,
          p_amount: data.amount,
          p_date: data.date ?? ctx.today(),
          p_note: data.note ?? null,
          p_today: ctx.today(),
        }),
      );
      const state = await loadState();
      const goal = findGoal(state, data.goalId);
      return {
        contribution: toGoalContribution(result.contribution),
        goal: goalProgressOf(state, goal, ctx.today()),
        newMilestones: newlyReachedMilestones(
          goal.milestones,
          result.before_current,
          result.after_current,
          result.target,
        ),
        completed: result.completed,
      } satisfies AddContributionResult;
    },

    listContributions: async (goalId) => {
      await selectById(ctx, 'goals', goalId, 'Meta', 'id');
      const rows = unwrap(
        await ctx.client
          .from('goal_contributions')
          .select('*')
          .eq('goal_id', goalId)
          .order('date', { ascending: false })
          .order('id', { ascending: false }),
      ) as GoalContributionRow[];
      return rows.map(toGoalContribution);
    },

    pause: async (id) =>
      fromRpc(await ctx.write(() => rpc<GoalRow>(ctx, 'pause_goal', { p_id: requireUuid(id, 'Meta') }))),
    resume: async (id) =>
      fromRpc(await ctx.write(() => rpc<GoalRow>(ctx, 'resume_goal', { p_id: requireUuid(id, 'Meta') }))),
    archive: async (id) =>
      fromRpc(await ctx.write(() => rpc<GoalRow>(ctx, 'archive_goal', { p_id: requireUuid(id, 'Meta') }))),

    reorder: async (orderedIds) => {
      for (const id of orderedIds) requireUuid(id, 'Meta');
      const rows = await ctx.write(() => rpc<GoalRow[]>(ctx, 'reorder_goals', { p_ids: orderedIds }));
      return rows.map(fromRpc).sort(byPriority);
    },

    duplicate: async (id) =>
      fromRpc(
        await ctx.write(() =>
          rpc<GoalRow>(ctx, 'duplicate_goal', { p_id: requireUuid(id, 'Meta'), p_today: ctx.today() }),
        ),
      ),
  };
}
