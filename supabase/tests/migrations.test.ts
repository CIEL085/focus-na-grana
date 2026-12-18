import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

import { createTestDb, createUser, one, rows } from './pglite';

describe('migrations', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(async () => {
    await db.close();
  });

  it('aplicam do zero e criam o catálogo de dicas', async () => {
    expect((await one<{ n: number }>(db, 'select count(*)::int n from public.tips')).n).toBe(24);
  });

  it('cadastro cria perfil e catálogos padrão', async () => {
    const id = await createUser(db, { displayName: 'Alex Exemplo' });
    const profile = await one<{ display_name: string; timezone: string }>(
      db,
      'select * from public.profiles where id = $1',
      [id],
    );
    expect(profile.display_name).toBe('Alex Exemplo');
    expect(profile.timezone).toBe('America/Sao_Paulo');
    expect(await rows(db, 'select 1 from public.categories where user_id = $1', [id])).toHaveLength(14);
    expect(await rows(db, 'select 1 from public.tags where user_id = $1', [id])).toHaveLength(12);
  });

  // 16 da pessoa + 4 das automações, menos `profiles` e `notification_settings` (chave = id da pessoa; o DELETE do
  // Realtime não passa pela RLS e vazaria esse id — revisão de segurança).
  it('Realtime publica 18 tabelas (e não tips, profiles nem notification_settings)', async () => {
    const t = await rows<{ tablename: string }>(
      db,
      "select tablename from pg_publication_tables where pubname = 'supabase_realtime'",
    );
    expect(t).toHaveLength(18);
    expect(t.map((r) => r.tablename)).not.toContain('tips');
    expect(t.map((r) => r.tablename)).not.toContain('profiles');
    expect(t.map((r) => r.tablename)).not.toContain('notification_settings');
  });

  it('nenhuma função de public/private é executável por visitante; as RPCs são por quem está logado', async () => {
    const fns = await rows<{ sig: string; anon: boolean; auth: boolean; trig: boolean }>(
      db,
      `select p.oid::regprocedure::text as sig, has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth, p.prorettype = 'trigger'::regtype as trig
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prokind = 'f'`,
    );
    expect(fns.length).toBeGreaterThan(40);
    expect(fns.filter((f) => f.anon).map((f) => f.sig)).toEqual([]);
    // Fora do alcance de quem está logado: o seed do cadastro e as funções do N8N (só service_role).
    const restricted = fns.filter((f) => !f.auth && !f.trig).map((f) => f.sig);
    expect(restricted.filter((sig) => !/^(public\.)?n8n_/.test(sig))).toEqual(['private.seed_user_defaults(uuid)']);
    expect(restricted.filter((sig) => /^(public\.)?n8n_/.test(sig))).toHaveLength(10);
  });

  it('seed.sql roda inteiro e deixa as duas contas separadas', async () => {
    const seeded = await createTestDb({ seed: true });
    const perUser = await rows<{ user_id: string; n: number }>(
      seeded,
      'select user_id, count(*)::int n from public.transactions group by user_id order by n desc',
    );
    expect(perUser).toHaveLength(2);
    expect(perUser[0]?.n).toBeGreaterThan(perUser[1]?.n ?? 0);
    expect((await one<{ n: number }>(seeded, 'select count(*)::int n from public.goal_contributions')).n).toBe(2);
    await seeded.close();
  });
});
