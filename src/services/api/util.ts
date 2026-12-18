/** Peças comuns da implementação Supabase: contexto, leitura de respostas, REST de uma linha e RPC. */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { AppData, IsoDate } from '@/types/entities';

import { NotFoundError, PersistenceError } from '../errors';
import { toServiceError } from './errors';
import type { SnapshotPart } from './snapshot';

export type Row = Record<string, unknown>;

export interface ApiContext {
  client: SupabaseClient;
  /** "Hoje" no formato `YYYY-MM-DD` (relógio injetável). */
  today: () => IsoDate;
  /** Retrato dos dados (ou só de algumas tabelas). Leituras simultâneas iguais compartilham a mesma consulta. */
  load(parts?: readonly SnapshotPart[]): Promise<AppData>;
  /** Roda uma gravação e, ao fim, descarta os retratos em andamento (a próxima leitura vê o que foi gravado). */
  write<T>(operation: () => PromiseLike<T>): Promise<T>;
}

interface Response<T> {
  data: T | null;
  error: unknown;
  status: number;
}

/**
 * Devolve `data` ou lança o `ServiceError` correspondente. Servidor fora do ar (status 0 ou 5xx) = sem conexão, mas só
 * quando o erro não é uma regra conhecida: o PostgREST responde 500 para as nossas `P0V01`/`P0C01`/`P0N01`.
 */
export function unwrap<T>(response: Response<T>): T {
  if (response.error) {
    const mapped = toServiceError(response.error);
    if (mapped instanceof PersistenceError && (response.status === 0 || response.status >= 500)) {
      throw PersistenceError.offline();
    }
    throw mapped;
  }
  return response.data as T;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string): boolean => UUID.test(value);

/** O Postgres recusa texto que não é uuid; para quem chama, um id assim é só "não encontrado". */
export function requireUuid(id: string, entity: string): string {
  if (!isUuid(id)) throw new NotFoundError(entity);
  return id;
}

/** Chama uma RPC (parâmetros `p_...`) e devolve o resultado. */
export async function rpc<T>(ctx: ApiContext, fn: string, args: Row = {}): Promise<T> {
  return unwrap<T>(await ctx.client.rpc(fn, args));
}

/** Uma linha por id, ou `NotFoundError(entity)`. */
export async function selectById<R = Row>(
  ctx: ApiContext,
  table: string,
  id: string,
  entity: string,
  columns = '*',
): Promise<R> {
  requireUuid(id, entity);
  const response = await ctx.client.from(table).select(columns).eq('id', id).maybeSingle();
  const row = unwrap(response as unknown as Response<R | null>);
  if (!row) throw new NotFoundError(entity);
  return row;
}

export async function insertOne<R = Row>(ctx: ApiContext, table: string, row: Row, columns = '*'): Promise<R> {
  return ctx.write(async () => {
    const response = await ctx.client.from(table).insert(row).select(columns).single();
    return unwrap(response as unknown as Response<R>);
  });
}

/** Atualiza uma linha. Patch vazio só lê (o PostgREST não aceita `update` sem campos). */
export async function updateById<R = Row>(
  ctx: ApiContext,
  table: string,
  id: string,
  patch: Row,
  entity: string,
  columns = '*',
): Promise<R> {
  if (Object.keys(patch).length === 0) return selectById<R>(ctx, table, id, entity, columns);
  requireUuid(id, entity);
  return ctx.write(async () => {
    const response = await ctx.client.from(table).update(patch).eq('id', id).select(columns).maybeSingle();
    const row = unwrap(response as unknown as Response<R | null>);
    if (!row) throw new NotFoundError(entity);
    return row;
  });
}

export async function deleteById(ctx: ApiContext, table: string, id: string, entity: string): Promise<void> {
  requireUuid(id, entity);
  await ctx.write(async () => {
    const rows = unwrap(await ctx.client.from(table).delete().eq('id', id).select('id'));
    if (rows.length === 0) throw new NotFoundError(entity);
  });
}

/** Converte as chaves de um objeto (camelCase) para colunas, pulando o que é `undefined` (`null` passa). */
export function toColumns(input: object, columns: Readonly<Record<string, string>>): Row {
  const out: Row = {};
  const source = input as Row;
  for (const [key, column] of Object.entries(columns)) {
    if (source[key] !== undefined) out[column] = source[key];
  }
  return out;
}
