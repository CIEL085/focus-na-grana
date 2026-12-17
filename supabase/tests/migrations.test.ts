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
