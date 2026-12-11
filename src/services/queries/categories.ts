import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CategoryInput, CategoryUpdate, TagInput, TagUpdate } from '@/types/schemas';

import { services } from '../index';
import type { ListOptions } from '../types';
import { queryKeys } from './keys';
import { requireId } from './util';

export function useCategories(options?: ListOptions) {
  return useQuery({
    queryKey: queryKeys.categories.list(options),
    queryFn: () => services.categories.list(options),
  });
}

export function useCategory(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.categories.detail(id ?? ''),
    queryFn: () => services.categories.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CategoryInput) => services.categories.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: CategoryUpdate }) => services.categories.update(vars.id, vars.patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
  });
}

export function useArchiveCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.categories.archive(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
  });
}

export function useUnarchiveCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.categories.unarchive(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
  });
}

/** Recebe os ids na nova ordem (drag & drop). */
export function useReorderCategories() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderedIds: string[]) => services.categories.reorder(orderedIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
  });
}

// ------------------------------------------------------------------- tags

export function useTags() {
  return useQuery({ queryKey: queryKeys.tags.list, queryFn: () => services.tags.list() });
}

export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TagInput) => services.tags.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.tags.all }),
  });
}

export function useUpdateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: TagUpdate }) => services.tags.update(vars.id, vars.patch),
    // A busca de lançamentos também casa pelo nome da tag: renomear muda o resultado.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tags.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
      ]),
  });
}

export function useRemoveTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.tags.remove(id),
    // A tag some dos lançamentos também.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tags.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
      ]),
  });
}

/** Tira o vínculo da tag com a categoria (vira tag livre). */
export function useUnlinkTagCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.tags.unlinkCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.tags.all }),
  });
}
