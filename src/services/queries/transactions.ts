import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MarkPaidInput, TransactionInput, TransactionUpdate } from '@/types/schemas';

import { services } from '../index';
import type { RemoveTransactionOptions, TransactionFilters } from '../types';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

/** Lançamentos com filtros combináveis (período, categoria, tag, cartão, valor, texto, tipo, status). */
export function useTransactions(filters?: TransactionFilters) {
  return useQuery({
    queryKey: queryKeys.transactions.list(filters),
    queryFn: () => services.transactions.list(filters),
  });
}

export function useTransaction(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.transactions.detail(id ?? ''),
    queryFn: () => services.transactions.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TransactionInput) => services.transactions.create(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

/** Vários lançamentos de uma vez (repetição): tudo ou nada, com uma única invalidação. */
export function useCreateTransactions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inputs: TransactionInput[]) => services.transactions.createMany(inputs),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: TransactionUpdate }) => services.transactions.update(vars.id, vars.patch),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useRemoveTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; options?: RemoveTransactionOptions }) =>
      services.transactions.remove(vars.id, vars.options),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useMarkPaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; input?: MarkPaidInput }) => services.transactions.markPaid(vars.id, vars.input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useMarkPending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.transactions.markPending(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}
