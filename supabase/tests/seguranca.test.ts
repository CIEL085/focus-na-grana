/**
 * Correções da revisão de segurança da Fase 2 (migration 20261217500000_seguranca_revisao.sql).
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asService, asUser, createTestDb, createUser, one, rows, sqlError } from './pglite';

let db: PGlite;
let ana: string;

beforeAll(async () => {
  db = await createTestDb();
  ana = await createUser(db, { displayName: 'Ana Exemplo' });
});

afterAll(async () => {
  await db.close();
});

const newJob = (name: string) =>
  asUser(db, ana, (q) =>
    one<{ id: string }>(q, "insert into public.import_jobs (kind, storage_path) values ('csv', $1) returning id", [
      `${ana}/${name}.csv`,
    ]),
  );

describe('fila de importação de extrato', () => {
  it('no máximo 3 extratos na fila por pessoa', async () => {
    await newJob('um');
    await newJob('dois');
    const third = await newJob('tres');
    const fourth = await sqlError(newJob('quatro'));
    expect(fourth.code).toBe('P0C01');
    expect(fourth.message).toContain('3 extratos na fila');
    // Terminado (erro), libera a vaga.
    await asService(db, (q) => q.query("update public.import_jobs set status = 'error' where id = $1", [third.id]));
    await newJob('quatro');
  });

  it('quem está logado só tenta de novo (error -> pending) ou confirma (ready -> confirmed)', async () => {
    const [job] = await asUser(db, ana, (q) =>
      rows<{ id: string }>(q, "select id from public.import_jobs where status = 'error'"),
    );
    const id = job!.id;
    const set = (status: string) =>
      asUser(db, ana, (q) => q.query('update public.import_jobs set status = $2 where id = $1', [id, status]));

    expect((await sqlError(set('confirmed'))).code).toBe('P0C01'); // error -> confirmed
    await asService(db, (q) => q.query('delete from public.import_jobs where id <> $1', [id]));
    await set('pending'); // error -> pending
    expect((await sqlError(set('confirmed'))).code).toBe('P0C01'); // pending -> confirmed
    await asService(db, (q) => q.query("update public.import_jobs set status = 'ready' where id = $1", [id]));
    expect((await sqlError(set('pending'))).code).toBe('P0C01'); // ready -> pending
    await set('confirmed'); // ready -> confirmed
  });
});

describe('privilégios', () => {
  it('visitante não tem privilégio em nenhuma tabela de public', async () => {
    // Por oid: com o nome, o planejador avalia has_table_privilege antes do filtro de schema (e quebra em auth.users).
    const granted = await rows<{ relname: string }>(
      db,
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p', 'v')
          and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
            or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))`,
    );
    expect(granted).toEqual([]);
  });

  it('histórico de alertas, dicas e linhas do extrato só o N8N escreve', async () => {
    const writable = await rows<{ t: string; p: string }>(
      db,
      `select t, p from unnest(array['notifications', 'fox_messages', 'import_rows']) t,
                        unnest(array['insert']) p
         where has_table_privilege('authenticated', format('public.%I', t), p)
       union all
       select 'notifications', p from unnest(array['update', 'delete']) p
         where has_table_privilege('authenticated', 'public.notifications', p)`,
    );
    expect(writable).toEqual([]);
  });
});
