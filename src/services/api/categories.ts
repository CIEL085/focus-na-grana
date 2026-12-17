import type { Category, Tag } from '@/types/entities';
import { categoryInputSchema, categoryUpdateSchema, tagInputSchema, tagUpdateSchema } from '@/types/schemas';

import { ValidationError } from '../errors';
import { parseInput } from '../shared/util';
import type { CategoriesService, TagsService } from '../types';
import { COLUMNS, toCategory, toTag, type CategoryRow, type TagRow } from './mappers';
import {
  deleteById,
  insertOne,
  isUuid,
  requireUuid,
  rpc,
  selectById,
  toColumns,
  unwrap,
  updateById,
  type ApiContext,
} from './util';

const byOrder = (a: Category, b: Category): number => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR');

export function createCategoriesService(ctx: ApiContext): CategoriesService {
  const setArchived = async (id: string, archived: boolean): Promise<Category> =>
    toCategory(await updateById<CategoryRow>(ctx, 'categories', id, { archived }, 'Categoria'));

  return {
    list: async (options) =>
      unwrap(await ctx.client.from('categories').select('*').order('position').order('id'))
        .map((row: CategoryRow) => toCategory(row))
        .filter((c: Category) => options?.includeArchived === true || !c.archived)
        .sort(byOrder),

    get: async (id) => toCategory(await selectById<CategoryRow>(ctx, 'categories', id, 'Categoria')),

    create: async (input) => {
      const data = parseInput(categoryInputSchema, input);
      return toCategory(await insertOne<CategoryRow>(ctx, 'categories', toColumns(data, COLUMNS.category)));
    },

    update: async (id, patch) => {
      const data = parseInput(categoryUpdateSchema, patch);
      return toCategory(
        await updateById<CategoryRow>(ctx, 'categories', id, toColumns(data, COLUMNS.category), 'Categoria'),
      );
    },

    archive: (id) => setArchived(id, true),
    unarchive: (id) => setArchived(id, false),

    reorder: async (orderedIds) => {
      for (const id of orderedIds) requireUuid(id, 'Categoria');
      const rows = await ctx.write(() => rpc<CategoryRow[]>(ctx, 'reorder_categories', { p_ids: orderedIds }));
      return rows.map(toCategory).sort(byOrder);
    },
  };
}

export function createTagsService(ctx: ApiContext): TagsService {
  /** Mesma mensagem do mock para categoria que não existe (a FK diria o mesmo, mas só depois de ir ao banco). */
  const checkCategory = (categoryId: string | undefined): void => {
    if (categoryId !== undefined && !isUuid(categoryId)) {
      throw new ValidationError([{ path: 'categoryId', message: 'Categoria não encontrada.' }]);
    }
  };

  return {
    list: async () =>
      unwrap(await ctx.client.from('tags').select('*'))
        .map((row: TagRow) => toTag(row))
        .sort((a: Tag, b: Tag) => a.name.localeCompare(b.name, 'pt-BR')),

    create: async (input) => {
      const data = parseInput(tagInputSchema, input);
      checkCategory(data.categoryId);
      return toTag(await insertOne<TagRow>(ctx, 'tags', toColumns(data, COLUMNS.tag)));
    },

    update: async (id, patch) => {
      const data = parseInput(tagUpdateSchema, patch);
      checkCategory(data.categoryId);
      return toTag(await updateById<TagRow>(ctx, 'tags', id, toColumns(data, COLUMNS.tag), 'Tag'));
    },

    remove: (id) => deleteById(ctx, 'tags', id, 'Tag'),

    unlinkCategory: async (id) => toTag(await updateById<TagRow>(ctx, 'tags', id, { category_id: null }, 'Tag')),
  };
}
