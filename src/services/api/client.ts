/**
 * Cliente único do Supabase (PLANEJAMENTO-FASE-2 §4).
 *
 * Só usa a chave pública (`VITE_SUPABASE_ANON_KEY`, a "publishable"): a segurança vem da RLS.
 * A `service_role` nunca entra no navegador nem no repositório.
 *
 * Criado sob demanda: no modo mock (sem variáveis) nada daqui é chamado e o app roda sem Supabase.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) {
    throw new Error(
      'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.local.',
    );
  }
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
