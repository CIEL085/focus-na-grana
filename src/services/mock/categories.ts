import type { Category, Tag } from '@/types/entities';
import { categoryInputSchema, categoryUpdateSchema, tagInputSchema, tagUpdateSchema } from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { CategoriesService, TagsService } from '../types';
import { readState, run, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput, replaceById } from '../shared/util';

const byOrder = (a: Category, b: Category): number => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR');

export function createCategoriesService(): CategoriesService {
  const setArchived = (id: string, archived: boolean): Category => {
    const state = readState();
    const next: Category = { ...findById(state.categories, id, 'Categoria'), archived };
    writeState({ ...state, categories: replaceById(state.categories, next) });
    return next;
  };

  return {
    list: (options) =>
      run(() =>
        readState()
          .categories.filter((c) => options?.includeArchived === true || !c.archived)
          .sort(byOrder),
      ),

    get: (id) => run(() => findById(readState().categories, id, 'Categoria')),

    create: (input) =>
      run(() => {
        const data = parseInput(categoryInputSchema, input);
        const state = readState();
        const category: Category = {
          id: newId(),
          name: data.name,
          color: data.color,
          icon: data.icon,
          kind: data.kind,
          description: data.description ?? '',
          order: data.order ?? Math.max(-1, ...state.categories.map((c) => c.order)) + 1,
          archived: data.archived ?? false,
        };
        writeState({ ...state, categories: [...state.categories, category] });
        return category;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(categoryUpdateSchema, patch);
        const state = readState();
        const current = findById(state.categories, id, 'Categoria');
        // Trocar o tipo tiraria a categoria dos seletores de despesa, mas o histórico continua ligado a ela.
        if (
          data.kind !== undefined &&
          data.kind !== current.kind &&
          (state.transactions.some((t) => t.categoryId === id) || state.debts.some((d) => d.categoryId === id))
        ) {
          throw new ConflictError('Esta categoria já tem lançamentos; crie outra do tipo desejado.');
        }
        const next = applyPatch(current, data);
        writeState({ ...state, categories: replaceById(state.categories, next) });
        return next;
      }),

    archive: (id) => run(() => setArchived(id, true)),
    unarchive: (id) => run(() => setArchived(id, false)),

    reorder: (orderedIds) =>
      run(() => {
        const state = readState();
        for (const id of orderedIds) findById(state.categories, id, 'Categoria');
        const listed = new Set(orderedIds);
        const rest = [...state.categories].sort(byOrder).filter((c) => !listed.has(c.id));
        const orderedIdsAll = [...orderedIds, ...rest.map((c) => c.id)];
        const position = new Map(orderedIdsAll.map((id, index) => [id, index]));
        const categories = state.categories.map((c) => ({ ...c, order: position.get(c.id) ?? c.order }));
        writeState({ ...state, categories });
        return [...categories].sort(byOrder);
      }),
  };
}

export function createTagsService(): TagsService {
  const checkCategory = (categoryId: string | undefined): void => {
    if (categoryId === undefined) return;
    if (!readState().categories.some((c) => c.id === categoryId)) {
      throw new ValidationError([{ path: 'categoryId', message: 'Categoria não encontrada.' }]);
    }
  };

  return {
    list: () => run(() => [...readState().tags].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))),

    create: (input) =>
      run(() => {
        const data = parseInput(tagInputSchema, input);
        checkCategory(data.categoryId);
        const state = readState();
        if (state.tags.some((t) => t.name.toLowerCase() === data.name.toLowerCase())) {
          throw new ValidationError([{ path: 'name', message: 'Já existe uma tag com esse nome.' }]);
        }
        const tag: Tag = {
          id: newId(),
          name: data.name,
          color: data.color,
          ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        };
        writeState({ ...state, tags: [...state.tags, tag] });
        return tag;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(tagUpdateSchema, patch);
        checkCategory(data.categoryId);
        const state = readState();
        const current = findById(state.tags, id, 'Tag');
        if (
          data.name !== undefined &&
          state.tags.some((t) => t.id !== id && t.name.toLowerCase() === data.name?.toLowerCase())
        ) {
          throw new ValidationError([{ path: 'name', message: 'Já existe uma tag com esse nome.' }]);
        }
        const next = applyPatch(current, data);
        writeState({ ...state, tags: replaceById(state.tags, next) });
        return next;
      }),

    remove: (id) =>
      run(() => {
        const state = readState();
        findById(state.tags, id, 'Tag');
        writeState({
          ...state,
          tags: state.tags.filter((t) => t.id !== id),
          transactions: state.transactions.map((t) =>
            t.tagIds.includes(id) ? { ...t, tagIds: t.tagIds.filter((x) => x !== id) } : t,
          ),
        });
      }),

    unlinkCategory: (id) =>
      run(() => {
        const state = readState();
        const next: Tag = omitKey(findById(state.tags, id, 'Tag'), 'categoryId');
        writeState({ ...state, tags: replaceById(state.tags, next) });
        return next;
      }),
  };
}
