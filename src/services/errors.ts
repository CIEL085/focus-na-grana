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

/** Não foi possível gravar (armazenamento cheio ou bloqueado): a alteração NÃO foi salva. */
export class PersistenceError extends ServiceError {
  constructor() {
    super('persistence', 'Não foi possível salvar: o armazenamento do navegador está cheio ou bloqueado.');
    this.name = 'PersistenceError';
  }
}
