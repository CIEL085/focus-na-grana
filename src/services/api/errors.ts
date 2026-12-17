/**
 * Tradução dos erros do Supabase para `ServiceError` (PLANEJAMENTO-FASE-2 §3.4).
 *
 * PROVISÓRIO: esta é uma cópia mínima só para a branch `sync` compilar. O agente `api` escreve a versão
 * definitiva do mesmo arquivo (mesma assinatura: `toServiceError(error: unknown): Error`); no merge, fique com a dele.
 */
import {
  ConflictError,
  isNetworkFailure,
  NotFoundError,
  PersistenceError,
  ServiceError,
  ValidationError,
} from '../errors';

interface DbError {
  code?: string;
  message?: string;
  hint?: string | null;
  details?: string | null;
}

export function toServiceError(error: unknown): Error {
  if (error instanceof ServiceError) return error;
  if (isNetworkFailure(error)) return PersistenceError.offline();
  const { code, message, hint } = (typeof error === 'object' && error !== null ? error : {}) as DbError;
  const text = message ?? 'Não foi possível concluir a operação.';
  if (code === 'P0V01') return new ValidationError([{ path: hint ?? '', message: text }]);
  if (code === 'P0C01' || code === '23505' || code === '23503') return new ConflictError(text);
  if (code === 'P0N01') return new NotFoundError(hint ?? 'Registro');
  if (code === 'PGRST116') return new NotFoundError('Registro');
  return error instanceof Error ? error : new Error(text);
}
