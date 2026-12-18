/** Montagem de pessoas de teste (dados 100% fictícios) para os testes de SQL. */
import type { PGlite } from '@electric-sql/pglite';

import { asUser, createUser, one, rows } from './pglite';

export interface Person {
  id: string;
  /** Conta corrente com saldo inicial de R$ 1.000,00. */
  account: string;
  account2: string;
  /** Cartão com fechamento no dia 25 e vencimento no dia 5 (do mês seguinte ao do fechamento). */
  card: string;
  /** Categoria de despesa e de receita (das padrão do cadastro). */
  expense: string;
  income: string;
  /** Tag padrão "mercado". */
  tag: string;
}

/** Pessoa nova com 2 contas e 1 cartão; categorias e tags vêm do cadastro. */
export async function createPerson(db: PGlite, displayName?: string): Promise<Person> {
  const id = await createUser(db, displayName === undefined ? {} : { displayName });
  return asUser(db, id, async (q) => {
    const account = await one<{ id: string }>(
      q,
      `insert into public.accounts (name, type, color, icon, initial_balance)
       values ('Conta corrente', 'checking', '#112233', 'Landmark', 100000) returning id`,
    );
    const account2 = await one<{ id: string }>(
      q,
      `insert into public.accounts (name, type, color, icon) values ('Poupança', 'savings', '#223344', 'PiggyBank') returning id`,
    );
    const card = await one<{ id: string }>(
      q,
      `insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture)
       values ('Cartão Aurora', 'Banco Exemplo', 'visa', '1234', 500000, 25, 5, 'black') returning id`,
    );
    const expense = await one<{ id: string }>(q, `select id from public.categories where name = 'Alimentação'`);
    const income = await one<{ id: string }>(q, `select id from public.categories where name = 'Salário'`);
    const tag = await one<{ id: string }>(q, `select id from public.tags where name = 'mercado'`);
    return {
      id,
      account: account.id,
      account2: account2.id,
      card: card.id,
      expense: expense.id,
      income: income.id,
      tag: tag.id,
    };
  });
}

/** `YYYY-MM-DD` de hoje (no fuso da pessoa) somado a `days` dias. */
export async function dayFromToday(db: PGlite, days = 0): Promise<string> {
  const r = await one<{ d: string }>(db, 'select (private.user_today() + $1::int)::text as d', [days]);
  return r.d;
}

/** Cria lançamentos pela RPC (como a pessoa) e devolve o jsonb retornado. */
export async function createTx(
  db: PGlite,
  person: Person,
  items: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  return asUser(db, person.id, async (q) => {
    const r = await one<{ r: Record<string, unknown>[] }>(q, 'select public.create_transactions($1::jsonb) as r', [
      JSON.stringify(items),
    ]);
    return r.r;
  });
}

/** Chama uma função pública como a pessoa e devolve o primeiro valor da primeira linha. */
export async function call<T = unknown>(db: PGlite, userId: string, sql: string, params: unknown[] = []): Promise<T> {
  return asUser(db, userId, async (q) => {
    const [row] = await rows<Record<string, T>>(q, sql, params);
    if (row === undefined) throw new Error('Sem linhas');
    return Object.values(row)[0] as T;
  });
}
