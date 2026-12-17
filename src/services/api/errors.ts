/**
 * Erros do Supabase/PostgREST → erros da camada de serviços (docs/fase-2/BANCO.md §4 e PLANEJAMENTO-FASE-2 §3.4).
 * As RPCs já levantam a mensagem em pt-BR (igual à do mock) com um código próprio: `P0V01` validação (`hint` = campo),
 * `P0C01` conflito, `P0N01` não encontrado (`hint` = entidade). O resto vem das restrições do Postgres.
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
  details?: string | null;
  hint?: string | null;
}

/** Restrição violada, como vem na mensagem do Postgres (`... constraint "nome" ...`). */
const constraintOf = (error: DbError): string =>
  /constraint "([^"]+)"/.exec(`${error.message ?? ''} ${error.details ?? ''}`)?.[1] ?? '';

const invalid = (path: string, message: string): ValidationError => new ValidationError([{ path, message }]);

/** FK que aponta para um registro que não existe (insert/update): `<tabela>_<alvo>_fk`. */
const MISSING_REFERENCE: readonly (readonly [RegExp, string, string])[] = [
  [/category/, 'categoryId', 'Categoria não encontrada.'],
  [/account/, 'accountId', 'Conta não encontrada.'],
  [/card/, 'cardId', 'Cartão não encontrado.'],
  [/debt/, 'debtId', 'Dívida não encontrada.'],
  [/tag/, 'tagIds', 'Tag não encontrada.'],
  [/investment/, 'linkedInvestmentIds', 'Investimento não encontrado.'],
  [/goal/, 'goalId', 'Meta não encontrada.'],
];

function fromConstraint(error: DbError): Error | undefined {
  const name = constraintOf(error);
  switch (error.code) {
    case '23505':
      if (name === 'tags_user_id_lower_name_key') return invalid('name', 'Já existe uma tag com esse nome.');
      if (name === 'invoice_payments_card_id_invoice_month_key') return new ConflictError('Esta fatura já foi paga.');
      if (name === 'goals_user_id_priority_key') return invalid('priority', 'Já existe uma meta com essa prioridade.');
      return new ConflictError('Este registro já existe.');
    case '23503': {
      // "update or delete on table ..." = tentaram apagar algo que ainda é usado; "insert or update" = apontou para nada.
      if ((error.message ?? '').startsWith('update or delete')) {
        return new ConflictError(
          (error.message ?? '').includes('cards')
            ? 'Este cartão tem lançamentos e não pode ser removido.'
            : 'Este registro está em uso e não pode ser removido.',
        );
      }
      const found = MISSING_REFERENCE.find(([re]) => re.test(name));
      return found ? invalid(found[1], found[2]) : invalid('', 'Registro relacionado não encontrado.');
    }
    case '23514':
      if (name === 'investments_maturity_check')
        return invalid('maturity', 'O vencimento não pode ser antes da data da aplicação.');
      if (name === 'investments_yield_rate_needed')
        return invalid('yieldRate', 'Informe o indexador e o percentual juntos.');
      if (name === 'cards_last4_check') return invalid('last4', 'Informe apenas os 4 últimos dígitos.');
      return invalid('', 'Dados inválidos.');
    default:
      return undefined;
  }
}

/**
 * Converte o erro de uma chamada ao Supabase num `ServiceError` (ou, para falha de rede/servidor,
 * `PersistenceError.offline()`). Já sendo um erro de serviço, devolve o próprio.
 */
export function toServiceError(error: unknown): Error {
  if (error instanceof ServiceError) return error;
  if (isNetworkFailure(error)) return PersistenceError.offline();
  if (typeof error !== 'object' || error === null) return new PersistenceError(GENERIC_MESSAGE);
  const e = error as DbError;
  const message = e.message ?? '';
  switch (e.code) {
    case 'P0V01':
      return invalid(e.hint ?? '', message);
    case 'P0C01':
      return new ConflictError(message);
    case 'P0N01':
      return new NotFoundError(e.hint ?? 'Registro');
    case 'PGRST116':
    case '22P02': // texto que não é uuid
      return new NotFoundError('Registro');
    default:
      return fromConstraint(e) ?? new PersistenceError(GENERIC_MESSAGE);
  }
}

const GENERIC_MESSAGE = 'Não foi possível concluir a operação. Tente de novo em instantes.';
