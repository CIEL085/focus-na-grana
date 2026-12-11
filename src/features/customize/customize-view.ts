/** Lógica pura da tela Personalizar: formulários, reordenação por teclado, contagem e agrupamento de tags. */
import { ServiceError } from '@/services/errors';
import type { Category, CategoryKind, Tag, Transaction } from '@/types/entities';
import { categoryInputSchema, tagInputSchema, type CategoryInput, type TagInput } from '@/types/schemas';

export const KIND_LABEL: Record<CategoryKind, string> = {
  expense: 'Despesa',
  income: 'Receita',
  investment: 'Investimento',
};

export const KIND_OPTIONS = (['expense', 'income', 'investment'] as const).map((value) => ({
  value,
  label: KIND_LABEL[value],
}));

/** Mensagem clara para qualquer erro do serviço (os do mock já vêm em português). */
export const messageOf = (error: unknown) =>
  error instanceof ServiceError ? error.message : 'Não deu para salvar agora. Tente de novo em instantes.';

type Errors<T> = Partial<Record<keyof T, string>>;
type FormResult<I, V> = { ok: true; input: I } | { ok: false; errors: Errors<V> };

/** Primeira mensagem do schema por campo do formulário. */
function firstErrors<V extends object>(
  values: V,
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Errors<V> {
  const errors: Errors<V> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && key in values && errors[key as keyof V] === undefined) {
      errors[key as keyof V] = issue.message;
    }
  }
  return errors;
}

// -------------------------------------------------------------- categoria

export interface CategoryFormValues {
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  description: string;
}

export function categoryToFormValues(category: Category): CategoryFormValues {
  const { name, kind, color, icon, description } = category;
  return { name, kind, color, icon, description };
}

export function validateCategoryForm(values: CategoryFormValues): FormResult<CategoryInput, CategoryFormValues> {
  const input: CategoryInput = { ...values, name: values.name.trim(), description: values.description.trim() };
  const parsed = categoryInputSchema.safeParse(input);
  return parsed.success ? { ok: true, input } : { ok: false, errors: firstErrors(values, parsed.error.issues) };
}

// -------------------------------------------------------------------- tag

export interface TagFormValues {
  name: string;
  color: string;
  /** '' = tag livre. */
  categoryId: string;
}

export function tagToFormValues(tag: Tag): TagFormValues {
  return { name: tag.name, color: tag.color, categoryId: tag.categoryId ?? '' };
}

/** `input.categoryId` ausente = livre (quem salva decide se precisa desvincular). */
export function validateTagForm(values: TagFormValues): FormResult<TagInput, TagFormValues> {
  const input: TagInput = {
    name: values.name.trim(),
    color: values.color,
    ...(values.categoryId !== '' && { categoryId: values.categoryId }),
  };
  const parsed = tagInputSchema.safeParse(input);
  return parsed.success ? { ok: true, input } : { ok: false, errors: firstErrors(values, parsed.error.issues) };
}

// ------------------------------------------------------------ reordenação

/** Move `id` `delta` posições (−1 sobe, +1 desce). Fora dos limites devolve a mesma lista. */
export function moveId(ids: readonly string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** Lista na ordem de `ids` (ids sem item correspondente são ignorados). */
export function inOrder<T extends { id: string }>(items: readonly T[], ids: readonly string[]): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// ------------------------------------------------------------------- tags

/** Quantos lançamentos usam cada tag. */
export function countTagUsage(transactions: readonly Pick<Transaction, 'tagIds'>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const tx of transactions) for (const id of tx.tagIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export interface TagGroup {
  /** `null` = tags livres. */
  category: Category | null;
  tags: Tag[];
}

/**
 * Tags agrupadas pela categoria (na ordem das categorias), com as livres no fim. Tag vinculada a uma categoria
 * que não está na lista (ex.: excluída) cai nas livres para não sumir da tela.
 */
export function groupTags(tags: readonly Tag[], categories: readonly Category[]): TagGroup[] {
  const known = new Set(categories.map((c) => c.id));
  const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name, 'pt-BR');
  const groups: TagGroup[] = categories
    .map((category) => ({ category, tags: tags.filter((t) => t.categoryId === category.id).sort(byName) }))
    .filter((g) => g.tags.length > 0);
  const free = tags.filter((t) => t.categoryId === undefined || !known.has(t.categoryId)).sort(byName);
  if (free.length > 0) groups.push({ category: null, tags: free });
  return groups;
}

export const usageText = (count: number) =>
  count === 0 ? 'Sem uso ainda' : count === 1 ? '1 lançamento' : `${count} lançamentos`;
