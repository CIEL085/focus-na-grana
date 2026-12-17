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
    const profile = await one<{ display_name: string; timezone: string }>(db, 'select * from public.profiles where id = $1', [id]);
    expect(profile.display_name).toBe('Alex Exemplo');
    expect(profile.timezone).toBe('America/Sao_Paulo');
    expect(await rows(db, 'select 1 from public.categories where user_id = $1', [id])).toHaveLength(14);
    expect(await rows(db, 'select 1 from public.tags where user_id = $1', [id])).toHaveLength(12);
  });
});
