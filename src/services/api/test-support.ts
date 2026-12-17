/**
 * Apoio dos testes contra o Supabase (`npm run test:db`). NUNCA é importado pelo app: só pelos `*.db.spec.ts`.
 *
 * Roda em Node, com as variáveis vindas de `scripts/with-env.mjs` (`.env.local`): `VITE_SUPABASE_URL`,
 * `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. Nenhum valor é impresso. A chave `service_role` só
 * é usada aqui (criar/apagar as pessoas de teste e limpar as tabelas); o app em teste usa o cliente logado
 * com a chave pública, então a RLS vale de verdade.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { AppData } from '@/types/entities';

import type { Services } from '../types';

type Env = Record<string, string | undefined>;
// `process` não está nos tipos do app (só `vite/client`); este arquivo roda só em Node.
const env: Env = (globalThis as unknown as { process?: { env: Env } }).process?.env ?? {};

export const hasDbEnv = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY);

function need(name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Variável ${name} não definida (veja .env.example e scripts/with-env.mjs).`);
  return value;
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export interface TestUser {
  id: string;
  email: string;
  /** Cliente já logado com a chave pública (a RLS vale). Passe para `createApiServices({ client })`. */
  client: SupabaseClient;
}

export interface TestUsers {
  a: TestUser;
  b: TestUser;
  /** Cliente `service_role` (ignora a RLS). Só para preparar/limpar dados de teste. */
  admin: SupabaseClient;
  /** Apaga as duas pessoas (e, em cascata, tudo o que é delas). */
  cleanup(): Promise<void>;
}

/**
 * Tabelas da pessoa, dos filhos para os pais (ordem segura para apagar com FK `restrict`). Conferida com as
 * migrations (`schema_base` e `automacoes_tabelas`). `profiles` e `notification_settings` ficam (são da pessoa, não
 * dos dados). `tips` é global e não entra.
 */
export const USER_TABLES_CHILDREN_FIRST = [
  'import_rows',
  'import_jobs',
  'notifications',
  'fox_messages',
  'notification_settings',
  'invoice_payments',
  'balance_adjustments',
  'transfers',
  'goal_contributions',
  'goal_investments',
  'goals',
  'transaction_tags',
  'transactions',
  'debts',
  'investments',
  'card_rules',
  'cards',
  'tags',
  'categories',
  'accounts',
] as const;

async function createUser(admin: SupabaseClient, label: string): Promise<TestUser> {
  const email = `fng-teste-${label}-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = `${crypto.randomUUID()}-Aa1!`; // só em memória, nunca impressa
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(`Não criou a pessoa de teste ${label}: ${created.error.message}`);
  const client = createClient(need('VITE_SUPABASE_URL'), need('VITE_SUPABASE_ANON_KEY'), clientOptions);
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) throw new Error(`Não entrou como a pessoa de teste ${label}: ${login.error.message}`);
  return { id: created.data.user.id, email, client };
}

/** Cria duas pessoas de teste (A e B, para os testes de RLS) já logadas. Chame `cleanup()` no fim. */
export async function createTestUsers(): Promise<TestUsers> {
  const admin = createClient(need('VITE_SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), clientOptions);
  const a = await createUser(admin, 'a');
  const b = await createUser(admin, 'b').catch(async (error: unknown) => {
    await admin.auth.admin.deleteUser(a.id); // não deixa a pessoa A órfã
    throw error;
  });
  return {
    a,
    b,
    admin,
    cleanup: async () => {
      await admin.auth.admin.deleteUser(a.id);
      await admin.auth.admin.deleteUser(b.id);
    },
  };
}

/**
 * Apaga todos os dados de uma pessoa (mantém a pessoa e o perfil). É o `reset` entre um teste e outro.
 * Cada `delete` filtra por `user_id`, então não toca em dados de outras pessoas.
 */
export async function wipeUserData(admin: SupabaseClient, userId: string): Promise<void> {
  for (const table of USER_TABLES_CHILDREN_FIRST) {
    const { error } = await admin.from(table).delete().eq('user_id', userId);
    if (error) throw new Error(`Falha ao limpar ${table}: ${error.message}`);
  }
}

// ------------------------------------------------------- ids do seed no Supabase

/**
 * `import_app_data` troca todo id do JSON por `md5(user_id:id)::uuid` (o `id` é chave global, e o seed do mock tem ids
 * fixos iguais para todo mundo; ver migration `rpc_import_account`). Já a suíte de contrato escreve os ids do seed
 * (`ACC.checking`, `CARD.nuvem`...) direto nos testes. Para os testes não saberem disso, este envelope traduz, só no
 * teste: o que entra (argumentos) vai do id do seed para o id do banco, e o que sai (resultados, inclusive chaves de
 * objeto como `cortePorCategoria`) faz o caminho inverso. Em produção ninguém usa isto.
 * `data.importAppData` fica sem tradução: ele recebe o JSON com os ids antigos e é o próprio banco que os troca.
 */
export async function withSeedIds(services: Services, userId: string, seed: AppData): Promise<Services> {
  const specifier = 'node:crypto'; // sem tipos do Node no app; este arquivo só roda no Node
  const { createHash } = (await import(/* @vite-ignore */ specifier)) as {
    createHash: (algorithm: 'md5') => { update(text: string): { digest(encoding: 'hex'): string } };
  };
  const dbId = (old: string): string => {
    const h = createHash('md5').update(`${userId}:${old}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const tipIds = new Set(seed.tips.map((t) => t.id)); // dicas são globais: o id não muda
  const toDb = new Map<string, string>();
  const toSeed = new Map<string, string>();
  const collect = (value: unknown, key?: string): void => {
    if (Array.isArray(value))
      value.forEach((v) => {
        collect(v, key);
      });
    else if (typeof value === 'object' && value !== null) {
      for (const [k, v] of Object.entries(value)) collect(v, k);
    } else if (
      typeof value === 'string' &&
      key !== undefined &&
      (key === 'id' || key.endsWith('Id') || key.endsWith('Ids'))
    ) {
      if (!tipIds.has(value) && !toDb.has(value)) {
        const fresh = dbId(value);
        toDb.set(value, fresh);
        toSeed.set(fresh, value);
      }
    }
  };
  collect({ ...seed, tips: [] });

  const translate = (value: unknown, map: Map<string, string>): unknown => {
    if (typeof value === 'string') return map.get(value) ?? value;
    if (Array.isArray(value)) return value.map((v) => translate(v, map));
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [map.get(k) ?? k, translate(v, map)]));
    }
    return value;
  };

  const wrap = <T extends object>(service: T, skip: readonly string[] = []): T =>
    new Proxy(service, {
      get(target, name, receiver) {
        const member: unknown = Reflect.get(target, name, receiver);
        if (typeof member !== 'function') return member;
        return async (...args: unknown[]) => {
          const input = skip.includes(String(name)) ? args : args.map((a) => translate(a, toDb));
          return translate(await (member as (...a: unknown[]) => Promise<unknown>).apply(target, input), toSeed);
        };
      },
    });

  return Object.fromEntries(
    Object.entries(services).map(([name, service]) => [
      name,
      wrap(service as object, name === 'data' ? ['importAppData'] : []),
    ]),
  ) as unknown as Services;
}
