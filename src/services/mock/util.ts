import type { z } from 'zod';

import { isYearMonth } from '@/lib/dates';

import { NotFoundError, ValidationError } from '../errors';

/** Valida a entrada com o schema e devolve o resultado tipado, ou lança `ValidationError`. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  return result.data;
}

export function newId(): string {
  return crypto.randomUUID();
}

/** Procura por id ou lança `NotFoundError`. */
export function findById<T extends { id: string }>(items: readonly T[], id: string, entity: string): T {
  const found = items.find((item) => item.id === id);
  if (!found) throw new NotFoundError(entity);
  return found;
}

/** Aplica um patch ignorando campos `undefined` (campo ausente = não mexer). */
export function applyPatch<T extends object>(base: T, patch: object): T {
  const defined = Object.entries(patch).filter(([, value]) => value !== undefined);
  return { ...base, ...Object.fromEntries(defined) };
}

export function replaceById<T extends { id: string }>(items: readonly T[], next: T): T[] {
  return items.map((item) => (item.id === next.id ? next : item));
}

/** Devolve uma cópia sem as chaves com valor `undefined` (útil com `exactOptionalPropertyTypes`). */
export function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Cópia do objeto sem uma chave (alternativa a desestruturar só para descartar). */
export function omitKey<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== key)) as Omit<T, K>;
}

/** Garante um mês `AAAA-MM` válido (senão `ValidationError`, nunca `RangeError`). */
export function assertMonth(month: string): void {
  if (!isYearMonth(month)) throw new ValidationError([{ path: 'month', message: 'Mês inválido (use AAAA-MM).' }]);
}
