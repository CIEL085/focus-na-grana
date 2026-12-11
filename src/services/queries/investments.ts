import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { InvestmentInput } from '@/types/schemas';

import { services } from '../index';
import type { InvestmentPatch } from '../types';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

export function useInvestments() {
  return useQuery({ queryKey: queryKeys.investments.list, queryFn: () => services.investments.list() });
}

export function useInvestment(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.investments.detail(id ?? ''),
    queryFn: () => services.investments.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useCreateInvestment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: InvestmentInput) => services.investments.create(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUpdateInvestment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: InvestmentPatch }) => services.investments.update(vars.id, vars.patch),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useRemoveInvestment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.investments.remove(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}
