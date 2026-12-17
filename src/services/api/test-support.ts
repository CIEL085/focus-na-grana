/**
 * Apoio dos testes contra o Supabase (`npm run test:db`). NUNCA é importado pelo app: só pelos `*.db.spec.ts`.
 *
 * Roda em Node, com as variáveis vindas de `scripts/with-env.mjs` (`.env.local`): `VITE_SUPABASE_URL`,
 * `VITE_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. Nenhum valor é impresso. A chave `service_role` só
 * é usada aqui (criar/apagar as pessoas de teste e limpar as tabelas); o app em teste usa o cliente logado
 * com a chave pública, então a RLS vale de verdade.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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
 * Tabelas da pessoa, dos filhos para os pais (ordem segura para apagar com FK `restrict`).
 * shortcut: lista escrita a partir do PLANEJAMENTO-FASE-2 §3.2; confira com as migrations do agente `banco`
 * (nomes) e inclua as tabelas novas (automações etc.) se elas tiverem FK para estas.
 */
export const USER_TABLES_CHILDREN_FIRST = [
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
