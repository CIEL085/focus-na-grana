/**
 * Roda a suíte de contrato (`src/services/contract`) contra o Supabase de verdade (RLS ligada, pessoa de teste
 * logada). NÃO faz parte do `npm test`: o nome `.spec.ts` não entra no `include` do `vite.config.ts`. Roda com
 * `vitest.db.config.ts` (script `test:db`, que carrega o `.env.local` via `scripts/with-env.mjs`).
 *
 * O que este arquivo espera do agente `api` (ver docs/fase-2/agentes/contrato.md):
 *   - `src/services/api/index.ts` exportando `createApiServices({ client, today })` (feito).
 *   - `client`: o cliente `supabase-js` da pessoa logada (em vez do singleton `getSupabase()`).
 *   - `today`: relógio injetável. O contrato fixa o "hoje" em 2026-12-10 (os testes dependem dele).
 *   - `data.importAppData` funcionando: é por ele que o `reset` planta o seed.
 */
import { afterAll, beforeAll, describe } from 'vitest';

import { generateMockData } from '@/mocks/generator';

import { CONTRACT_TODAY, defineServicesContract, emptyAppData } from '../contract';
import type { Services } from '../types';
import { createApiServices } from './index';
import { createTestUsers, hasDbEnv, withSeedIds, wipeUserData, type TestUsers } from './test-support';

describe.skipIf(!hasDbEnv)('Supabase', () => {
  let users: TestUsers;
  let services: Services;
  let raw: Services;

  beforeAll(async () => {
    users = await createTestUsers();
    raw = createApiServices({ client: users.a.client, today: () => CONTRACT_TODAY });
    // Os testes usam os ids do seed; o banco usa ids derivados deles (ver `withSeedIds`).
    services = await withSeedIds(raw, users.a.id, generateMockData({ today: CONTRACT_TODAY }));
  }, 60_000);

  afterAll(async () => {
    await users.cleanup();
  }, 60_000);

  defineServicesContract('supabase', () => ({
    get services() {
      return services;
    },
    today: CONTRACT_TODAY,
    reset: async (state = 'seed') => {
      await wipeUserData(users.admin, users.a.id);
      // shortcut: "vazio" aqui é sem NADA (nem as categorias padrão do cadastro); basta para o contrato.
      // O seed entra pelo importAppData (RPC import_app_data), que também exercita a importação.
      const seed = generateMockData({ today: CONTRACT_TODAY });
      if (state === 'seed') await raw.data.importAppData(seed);
      else await raw.data.importAppData(emptyAppData(seed));
    },
  }));
});
