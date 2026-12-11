import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { DebtInput, DebtUpdate, PayInstallmentInput } from '@/types/schemas';

import { services } from '../index';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

export function useDebts() {
  return useQuery({ queryKey: queryKeys.debts.list, queryFn: () => services.debts.list() });
}

export function useDebt(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.debts.detail(id ?? ''),
    queryFn: () => services.debts.get(requireId(id)),
    enabled: id !== undefined,
  });
}

/** Parcelas (lançamentos) da dívida, da mais antiga para a mais nova. */
export function useDebtInstallments(debtId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.debts.installments(debtId ?? ''),
    queryFn: () => services.debts.listInstallments(requireId(debtId)),
    enabled: debtId !== undefined,
  });
}

export function useCreateDebt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DebtInput) => services.debts.create(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUpdateDebt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: DebtUpdate }) => services.debts.update(vars.id, vars.patch),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useRemoveDebt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.debts.remove(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function usePayInstallment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PayInstallmentInput) => services.debts.payInstallment(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}
