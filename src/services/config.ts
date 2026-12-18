/**
 * De onde vêm os dados (PLANEJAMENTO-FASE-2 §1, decisão 4).
 *
 * - `mock`: modo demonstração, tudo no `localStorage` (Fase 1). Padrão quando não há `VITE_SUPABASE_URL`,
 *   para quem clona o repositório público rodar sem conta.
 * - `api`: Supabase (Fase 2), com login e RLS.
 */
export type DataSource = 'mock' | 'api';

function resolveDataSource(): DataSource {
  const explicit = import.meta.env.VITE_DATA_SOURCE as string | undefined;
  if (explicit === 'mock' || explicit === 'api') return explicit;
  return import.meta.env.VITE_SUPABASE_URL ? 'api' : 'mock';
}

export const DATA_SOURCE: DataSource = resolveDataSource();

export const isApiMode = DATA_SOURCE === 'api';
