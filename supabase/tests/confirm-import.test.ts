/**
 * Testes da RPC `confirm_import` (Etapa 7c): a pessoa revisou as linhas do extrato e confirma.
 * RLS com duas pessoas, dupla confirmação, linhas desmarcadas, categoria faltando, "inverter sinais" e deduplicação.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asAnon, asService, asUser, createTestDb, createUser, one, rows, sqlError } from './pglite';

interface Person {
  id: string;
  account: string;
  food: string;
  salary: string;
}

let db: PGlite;
let a: Person;
let b: Person;

async function createPerson(name: string): Promise<Person> {
  const id = await createUser(db, { displayName: name });
  return asUser(db, id, async (q) => ({
    id,
    account: (
      await one<{ id: string }>(
        q,
        `insert into public.accounts (name, type, color, icon, initial_balance)
         values ('Conta corrente', 'checking', '#112233', 'Landmark', 100000) returning id`,
      )
    ).id,
    food: (await one<{ id: string }>(q, `select id from public.categories where name = 'Alimentação'`)).id,
    salary: (await one<{ id: string }>(q, `select id from public.categories where name = 'Salário'`)).id,
  }));
}

interface RowSeed {
  date?: string;
  description: string;
  amount: number;
  category?: string | null;
  selected?: boolean;
}

/** Job do N8N já `ready` com as linhas dadas (insere como `service_role`, como o N8N faria). */
async function readyJob(person: Person, seed: RowSeed[], status = 'ready'): Promise<string> {
  const job = await asUser(db, person.id, (q) =>
    one<{ id: string }>(q, "insert into public.import_jobs (kind, storage_path) values ('csv', $1) returning id", [
      `${person.id}/${crypto.randomUUID()}.csv`,
    ]),
  );
  await asService(db, async (q) => {
    for (const [position, r] of seed.entries()) {
      await q.query(
        `insert into public.import_rows (user_id, job_id, position, date, description, amount, category_id, selected)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          person.id,
          job.id,
          position,
          r.date ?? '2026-12-01',
          r.description,
          r.amount,
          r.category ?? null,
          r.selected ?? true,
        ],
      );
    }
    await q.query('update public.import_jobs set status = $2, rows_count = $3 where id = $1', [
      job.id,
      status,
      seed.length,
    ]);
  });
  return job.id;
}

const confirm = (person: Person, job: string, account = person.account, method = 'pix', invert = false) =>
  asUser(db, person.id, (q) =>
    one<{ result: { created: number; skipped: number; ignored: number } }>(
      q,
      'select public.confirm_import($1, $2, $3, $4) as result',
      [job, account, method, invert],
    ).then((r) => r.result),
  );

const transactionsOf = (person: Person) =>
  asUser(db, person.id, (q) =>
    rows<{
      description: string;
      kind: string;
      amount: number;
      status: string;
      payment_method: string;
      account_id: string;
    }>(
      q,
      'select description, kind, amount::int as amount, status, payment_method, account_id from public.transactions order by description',
    ),
  );

beforeAll(async () => {
  db = await createTestDb();
  a = await createPerson('Ana Exemplo');
  b = await createPerson('Bruno Exemplo');
});

afterAll(async () => {
  await db.close();
});

describe('confirm_import', () => {
  it('cria os lançamentos (saída = variável, entrada = receita), marca o job e devolve as contagens', async () => {
    const job = await readyJob(a, [
      { description: 'Mercado Exemplo', amount: -4590, category: a.food },
      { description: 'Salário Exemplo', amount: 500000, category: a.salary },
      { description: 'Linha desmarcada', amount: -100, category: a.food, selected: false },
    ]);

    expect(await confirm(a, job)).toEqual({ created: 2, skipped: 0, ignored: 1 });

    expect(await transactionsOf(a)).toEqual([
      {
        description: 'Mercado Exemplo',
        kind: 'variable',
        amount: 4590,
        status: 'paid',
        payment_method: 'pix',
        account_id: a.account,
      },
      {
        description: 'Salário Exemplo',
        kind: 'income',
        amount: 500000,
        status: 'paid',
        payment_method: 'pix',
        account_id: a.account,
      },
    ]);
    expect(await one(db, 'select status from public.import_jobs where id = $1', [job])).toEqual({
      status: 'confirmed',
    });
  });

  it('não deixa confirmar duas vezes (P0C01) nem duplica lançamentos', async () => {
    const job = await readyJob(a, [{ description: 'Padaria Exemplo', amount: -1250, category: a.food }]);
    await confirm(a, job);

    const error = await sqlError(confirm(a, job));
    expect(error.code).toBe('P0C01');
    expect(error.message).toBe('Esta importação já foi confirmada.');
    const count = await asUser(db, a.id, (q) =>
      one<{ n: number }>(q, "select count(*)::int as n from public.transactions where description = 'Padaria Exemplo'"),
    );
    expect(count.n).toBe(1);
  });

  it('só confirma job `ready` (pendente, em leitura e com erro dão P0C01)', async () => {
    for (const status of ['pending', 'processing', 'error']) {
      const job = await readyJob(a, [{ description: `Status ${status}`, amount: -100, category: a.food }], status);
      const error = await sqlError(confirm(a, job));
      expect(error.code).toBe('P0C01');
    }
    expect(await transactionsOf(a).then((t) => t.filter((x) => x.description.startsWith('Status ')))).toEqual([]);
  });

  it('exige categoria nas linhas marcadas (P0V01, hint categoryId) e não grava nada', async () => {
    const job = await readyJob(a, [
      { description: 'Com categoria', amount: -100, category: a.food },
      { description: 'Sem categoria', amount: -200, category: null },
      { description: 'Sem categoria 2', amount: -300, category: null },
      { description: 'Sem categoria mas desmarcada', amount: -400, category: null, selected: false },
    ]);

    const error = await sqlError(confirm(a, job));
    expect(error.code).toBe('P0V01');
    expect(error.hint).toBe('categoryId');
    expect(error.message).toBe('Escolha a categoria de 2 lançamentos antes de confirmar.');
    expect((await transactionsOf(a)).filter((t) => t.description === 'Com categoria')).toEqual([]);
    expect(
      (await one<{ status: string }>(db, 'select status from public.import_jobs where id = $1', [job])).status,
    ).toBe('ready');
  });

  it('categoria de tipo errado para o sentido da linha conta como categoria faltando', async () => {
    const job = await readyJob(a, [
      { description: 'Entrada com categoria de despesa', amount: 1000, category: a.food },
    ]);
    const error = await sqlError(confirm(a, job));
    expect(error).toMatchObject({ code: 'P0V01', hint: 'categoryId' });
    expect(error.message).toBe('Escolha a categoria de 1 lançamento antes de confirmar.');
  });

  it('"inverter sinais": extrato de cartão com compras positivas vira despesa', async () => {
    const job = await readyJob(a, [
      { description: 'Compra no cartão', amount: 8000, category: a.food },
      { description: 'Estorno no cartão', amount: -2000, category: a.salary },
    ]);

    expect(await confirm(a, job, a.account, 'debit', true)).toEqual({ created: 2, skipped: 0, ignored: 0 });
    const made = (await transactionsOf(a)).filter((t) =>
      ['Compra no cartão', 'Estorno no cartão'].includes(t.description),
    );
    expect(made).toEqual([
      {
        description: 'Compra no cartão',
        kind: 'variable',
        amount: 8000,
        status: 'paid',
        payment_method: 'debit',
        account_id: a.account,
      },
      {
        description: 'Estorno no cartão',
        kind: 'income',
        amount: 2000,
        status: 'paid',
        payment_method: 'debit',
        account_id: a.account,
      },
    ]);
    // O valor gravado na linha do extrato não muda.
    expect(
      await asUser(db, a.id, (q) =>
        rows(q, 'select amount::int as amount from public.import_rows where job_id = $1 order by position', [job]),
      ),
    ).toEqual([{ amount: 8000 }, { amount: -2000 }]);
  });

  it('pula linha que já tem lançamento igual (mesma conta, data, valor, sentido e descrição) e conta como pulada', async () => {
    await asUser(db, a.id, (q) =>
      q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status)
         values ('variable', 7777, '2026-11-20', 'Farmácia Exemplo', $1, 'pix', $2, 'paid')`,
        [a.food, a.account],
      ),
    );
    const job = await readyJob(a, [
      { date: '2026-11-20', description: 'FARMÁCIA EXEMPLO', amount: -7777, category: a.food },
      { date: '2026-11-21', description: 'Farmácia Exemplo', amount: -7777, category: a.food },
      // dois iguais no mesmo extrato entram os dois (só compara com o que já existia)
      { date: '2026-11-22', description: 'Café Exemplo', amount: -900, category: a.food },
      { date: '2026-11-22', description: 'Café Exemplo', amount: -900, category: a.food },
    ]);

    expect(await confirm(a, job)).toEqual({ created: 3, skipped: 1, ignored: 0 });
  });

  it('valida a conta: obrigatória, de outra pessoa, arquivada', async () => {
    const job = await readyJob(a, [{ description: 'Conta errada', amount: -100, category: a.food }]);

    expect(
      await sqlError(asUser(db, a.id, (q) => q.query('select public.confirm_import($1, null)', [job]))),
    ).toMatchObject({
      code: 'P0V01',
      hint: 'accountId',
    });
    expect(await sqlError(confirm(a, job, b.account))).toMatchObject({
      code: 'P0V01',
      hint: 'accountId',
      message: 'Conta não encontrada.',
    });

    const archived = await asUser(db, a.id, (q) =>
      one<{ id: string }>(
        q,
        `insert into public.accounts (name, type, color, icon, initial_balance, archived)
         values ('Conta velha', 'checking', '#112233', 'Landmark', 0, true) returning id`,
      ),
    );
    expect(await sqlError(confirm(a, job, archived.id))).toMatchObject({
      code: 'P0V01',
      message: 'Esta conta está arquivada.',
    });
  });

  it('valida a forma de pagamento e exige ao menos uma linha marcada', async () => {
    const job = await readyJob(a, [
      { description: 'Tudo desmarcado', amount: -100, category: a.food, selected: false },
    ]);
    expect(await sqlError(confirm(a, job, a.account, 'credit'))).toMatchObject({
      code: 'P0V01',
      hint: 'paymentMethod',
    });
    expect(await sqlError(confirm(a, job))).toMatchObject({
      code: 'P0V01',
      hint: 'rows',
      message: 'Marque ao menos um lançamento para importar.',
    });
  });

  it('RLS: outra pessoa não confirma o job (P0N01); visitante sem login não chama a função', async () => {
    const job = await readyJob(a, [{ description: 'Só da Ana', amount: -100, category: a.food }]);

    expect(await sqlError(confirm(b, job))).toMatchObject({ code: 'P0N01', hint: 'Importação' });
    expect(
      await sqlError(asAnon(db, (q) => q.query('select public.confirm_import($1, $2)', [job, a.account]))),
    ).toMatchObject({
      code: '42501',
    });
    expect(
      (await one<{ status: string }>(db, 'select status from public.import_jobs where id = $1', [job])).status,
    ).toBe('ready');
    expect(await transactionsOf(b)).toEqual([]);
  });

  it('descrição longa é cortada em 120 caracteres', async () => {
    const job = await readyJob(a, [{ description: 'Z'.repeat(200), amount: -100, category: a.food }]);
    await confirm(a, job);
    const t = (await transactionsOf(a)).find((x) => x.description.startsWith('ZZZ'));
    expect(t?.description).toHaveLength(120);
  });
});
