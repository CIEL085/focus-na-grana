import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { YearMonth } from '@/types/entities';
import type { CardInput, CardUpdate, PayInvoiceInput } from '@/types/schemas';

import { services } from '../index';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

export function useCards() {
  return useQuery({ queryKey: queryKeys.cards.list, queryFn: () => services.cards.list() });
}

/** Cartões com limite usado/disponível. */
export function useCardUsage() {
  return useQuery({ queryKey: queryKeys.cards.usage, queryFn: () => services.cards.listWithUsage() });
}

export function useCard(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.cards.detail(id ?? ''),
    queryFn: () => services.cards.get(requireId(id)),
    enabled: id !== undefined,
  });
}

/** Fatura de um cartão em um mês de fechamento (`YYYY-MM`). */
export function useInvoice(cardId: string | undefined, month: YearMonth | undefined) {
  return useQuery({
    queryKey: queryKeys.cards.invoice(cardId ?? '', month ?? ''),
    queryFn: () => services.cards.getInvoice(requireId(cardId), requireId(month)),
    enabled: cardId !== undefined && month !== undefined,
  });
}

/** Todas as faturas com lançamentos (inclui as futuras com parcelas). */
export function useInvoices(cardId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.cards.invoices(cardId ?? ''),
    queryFn: () => services.cards.listInvoices(requireId(cardId)),
    enabled: cardId !== undefined,
  });
}

export function useCreateCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CardInput) => services.cards.create(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUpdateCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: CardUpdate }) => services.cards.update(vars.id, vars.patch),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useRemoveCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.cards.remove(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function usePayInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PayInvoiceInput) => services.cards.payInvoice(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}
