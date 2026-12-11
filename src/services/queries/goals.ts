import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { GoalContributionInput, GoalInput, GoalUpdate } from '@/types/schemas';

import { services } from '../index';
import type { ListOptions } from '../types';
import { queryKeys } from './keys';
import { requireId } from './util';

export function useGoals(options?: ListOptions) {
  return useQuery({ queryKey: queryKeys.goals.list(options), queryFn: () => services.goals.list(options) });
}

/** Metas com valor atual, alvo, quanto guardar por mês, status e marcos, por prioridade. */
export function useGoalsProgress(options?: ListOptions) {
  return useQuery({
    queryKey: queryKeys.goals.progress(options),
    queryFn: () => services.goals.listWithProgress(options),
  });
}

export function useGoal(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.goals.detail(id ?? ''),
    queryFn: () => services.goals.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useGoalContributions(goalId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.goals.contributions(goalId ?? ''),
    queryFn: () => services.goals.listContributions(requireId(goalId)),
    enabled: goalId !== undefined,
  });
}

function useInvalidateGoals() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.goals.all });
}

export function useCreateGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: (input: GoalInput) => services.goals.create(input), onSuccess: invalidate });
}

export function useUpdateGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: (vars: { id: string; patch: GoalUpdate }) => services.goals.update(vars.id, vars.patch),
    onSuccess: invalidate,
  });
}

/** Devolve marcos novos e se a meta foi concluída (o Fox reage e dispara o confete). */
export function useAddContribution() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: (input: GoalContributionInput) => services.goals.addContribution(input),
    onSuccess: invalidate,
  });
}

export function usePauseGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: (id: string) => services.goals.pause(id), onSuccess: invalidate });
}

export function useResumeGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: (id: string) => services.goals.resume(id), onSuccess: invalidate });
}

export function useArchiveGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: (id: string) => services.goals.archive(id), onSuccess: invalidate });
}

export function useReorderGoals() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: (orderedIds: string[]) => services.goals.reorder(orderedIds),
    onSuccess: invalidate,
  });
}

export function useDuplicateGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: (id: string) => services.goals.duplicate(id), onSuccess: invalidate });
}
