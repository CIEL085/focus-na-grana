/**
 * Roda a suíte de contrato (`src/services/contract`) contra o Supabase de verdade (RLS ligada, pessoa de teste
 * logada). NÃO faz parte do `npm test`: o nome `.spec.ts` não entra no `include` do `vite.config.ts`. Roda com
 * `vitest.db.config.ts` (script `test:db`, que carrega o `.env.local` via `scripts/with-env.mjs`).
 *
 * O que este arquivo espera do agente `api` (ver docs/fase-2/agentes/contrato.md):
 *   - `src/services/api/index.ts` exportando `createApiServices({ client, today })`.
 *   - `client`: o cliente `supabase-js` da pessoa logada (em vez do singleton `getSupabase()`).
 *   - `today`: relógio injetável. O contrato fixa o "hoje" em 2026-12-10 (os testes dependem dele).
 *   - `data.importAppData` funcionando: é por ele que o `reset` planta o seed.
 */
import { afterAll, beforeAll, describe } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

import { generateMockData } from '@/mocks/generator';
import type { IsoDate } from '@/types/entities';

import { CONTRACT_TODAY, defineServicesContract, emptyAppData } from '../contract';
import type { Services } from '../types';
import { createTestUsers, hasDbEnv, wipeUserData, type TestUsers } from './test-support';

type CreateApiServices = (options: { client: SupabaseClient; today?: () => IsoDate }) => Services;

async function loadCreateApiServices(): Promise<CreateApiServices> {
  // Import por variável de propósito: o módulo ainda não existe e o typecheck não pode quebrar.
  // TODO(api): trocar por `import { createApiServices } from './index'` quando o módulo existir.
  const specifier = './index';
  const mod = (await import(/* @vite-ignore */ specifier)) as { createApiServices?: CreateApiServices };
  if (!mod.createApiServices) throw new Error('src/services/api/index.ts ainda não exporta createApiServices.');
  return mod.createApiServices;
}

describe.skipIf(!hasDbEnv)('Supabase', () => {
  let users: TestUsers;
  let services: Services;

  beforeAll(async () => {
    users = await createTestUsers();
    const createApiServices = await loadCreateApiServices();
    services = createApiServices({ client: users.a.client, today: () => CONTRACT_TODAY });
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
      if (state === 'seed') await services.data.importAppData(seed);
      else await services.data.importAppData(emptyAppData(seed));
    },
  }));
});
