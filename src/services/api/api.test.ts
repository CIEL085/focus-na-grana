import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { ConflictError, NotFoundError, PersistenceError, ValidationError } from '../errors';
import { toServiceError } from './errors';
import { PAGE_SIZE, loadSnapshot } from './snapshot';

describe('toServiceError', () => {
  it('traduz os códigos das RPCs', () => {
    const v = toServiceError({ code: 'P0V01', message: 'Informe o valor.', hint: 'amount' });
    expect(v).toBeInstanceOf(ValidationError);
    expect(v).toMatchObject({ issues: [{ path: 'amount', message: 'Informe o valor.' }] });
    expect(toServiceError({ code: 'P0C01', message: 'Esta fatura já foi paga.' })).toBeInstanceOf(ConflictError);
    expect(toServiceError({ code: 'P0N01', message: 'x', hint: 'Meta' })).toEqual(new NotFoundError('Meta'));
  });

  it('traduz restrições do Postgres', () => {
    const tag = toServiceError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "tags_user_id_lower_name_key"',
    });
    expect(tag).toMatchObject({ issues: [{ path: 'name', message: 'Já existe uma tag com esse nome.' }] });
    expect(toServiceError({ code: '22P02', message: 'invalid input syntax for type uuid' })).toBeInstanceOf(
      NotFoundError,
    );
  });

  it('rede fora do ar vira "sem conexão"; o resto, erro genérico', () => {
    expect(toServiceError(new TypeError('Failed to fetch'))).toEqual(PersistenceError.offline());
    expect(toServiceError({ code: 'XX000', message: 'boom' })).toBeInstanceOf(PersistenceError);
  });
});

/** Cliente de mentira: cada tabela tem `total` linhas; devolve só a fatia pedida em `range`. */
function fakeClient(total: number, calls: [number, number][]): SupabaseClient {
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.order = () => q;
    q.maybeSingle = () => Promise.resolve({ data: null, error: null, status: 200 });
    q.range = (from: number, to: number) => {
      if (table === 'transactions') calls.push([from, to]);
      const n = table === 'transactions' ? Math.max(0, Math.min(to + 1, total) - from) : 0;
      return Promise.resolve({
        data: Array.from({ length: n }, (_, i) => ({
          id: `t${from + i}`,
          kind: 'expense',
          amount: 1,
          date: '2026-12-01',
          description: 'x',
          category_id: 'c',
          payment_method: 'pix',
          account_id: null,
          card_id: null,
          installment_n: null,
          installment_total: null,
          recurrence_frequency: null,
          recurrence_end_date: null,
          status: 'pending',
          purchase_id: null,
          debt_id: null,
          invoice_month: null,
          transaction_tags: [],
        })),
        error: null,
        status: 200,
      });
    };
    return q;
  };
  return { from: query } as unknown as SupabaseClient;
}

describe('loadSnapshot', () => {
  it('pagina acima de 1000 linhas até a página incompleta', async () => {
    const calls: [number, number][] = [];
    const data = await loadSnapshot(fakeClient(PAGE_SIZE * 2 + 5, calls), ['transactions']);
    expect(data.transactions).toHaveLength(PAGE_SIZE * 2 + 5);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('só lê as tabelas pedidas', async () => {
    const calls: [number, number][] = [];
    const data = await loadSnapshot(fakeClient(3, calls), ['accounts']);
    expect(calls).toEqual([]);
    expect(data.transactions).toEqual([]);
  });
});
