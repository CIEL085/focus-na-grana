/** Erros da camada de serviços. A Fase 2 (Supabase) deve lançar os mesmos tipos. */

export interface ValidationIssue {
  /** Caminho do campo, ex.: "amount" ou "recurrence.endDate". */
  path: string;
  message: string;
}

export type ServiceErrorCode = 'validation' | 'not_found' | 'conflict' | 'persistence';

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;

  constructor(code: ServiceErrorCode, message: string) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
  }
}

/** Entrada inválida (schema Zod ou regra de negócio sobre os campos). */
export class ValidationError extends ServiceError {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super('validation', issues[0]?.message ?? 'Dados inválidos.');
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

/** Registro não encontrado. */
export class NotFoundError extends ServiceError {
  constructor(entity: string) {
    super('not_found', `${entity} não encontrado(a).`);
    this.name = 'NotFoundError';
  }
}

/** A operação conflita com o estado atual (ex.: pagar fatura já paga, excluir cartão com lançamentos). */
export class ConflictError extends ServiceError {
  constructor(message: string) {
    super('conflict', message);
    this.name = 'ConflictError';
  }
}

export const STORAGE_FULL_MESSAGE = 'Não foi possível salvar: o armazenamento do navegador está cheio ou bloqueado.';
export const OFFLINE_MESSAGE = 'Sem conexão: a alteração não foi salva.';

/** Não foi possível gravar (armazenamento cheio ou bloqueado, ou sem conexão): a alteração NÃO foi salva. */
export class PersistenceError extends ServiceError {
  constructor(message: string = STORAGE_FULL_MESSAGE) {
    super('persistence', message);
    this.name = 'PersistenceError';
  }

  /** Falha de rede ou do servidor: usada pela implementação Supabase (ver `isNetworkFailure`). */
  static offline(): PersistenceError {
    return new PersistenceError(OFFLINE_MESSAGE);
  }
}

/**
 * Diz se um erro vindo do `fetch`/supabase-js é de rede ou do servidor (sem resposta, `status` 0 ou 5xx) e
 * não de regra de negócio. A implementação `api` converte esses casos com `PersistenceError.offline()`.
 */
export function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && (navigator as Partial<Navigator>).onLine === false) return true;
  if (typeof error !== 'object' || error === null) return false;
  const { status, message, name } = error as { status?: unknown; message?: unknown; name?: unknown };
  if (typeof status === 'number' && (status === 0 || status >= 500)) return true;
  if (error instanceof TypeError) return true; // fetch rejeita com TypeError quando não há rede
  if (name === 'AuthRetryableFetchError') return true;
  return (
    typeof message === 'string' &&
    /failed to fetch|network ?error|network request failed|load failed|fetch failed/i.test(message)
  );
}
