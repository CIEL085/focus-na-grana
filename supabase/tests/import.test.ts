import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateMockData } from '@/mocks/generator';

import { createPerson } from './fixtures';
import { asUser, createTestDb, createUser, one, rows, sqlError } from './pglite';

describe('import_app_data (AppData da Fase 1)', () => {
  let db: PGlite;
  const data = generateMockData();
  const payload = JSON.stringify(data);
  const counts = (userId: string, sql: string) => asUser(db, userId, async (q) => (await one<{ n: number }>(q, sql)).n);

  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(async () => {
    await db.close();
  });

  it('grava tudo numa conta vazia e as contagens batem', async () => {
    const id = await createUser(db);
    const out = await asUser(
      db,
      id,
      async (q) =>
        (await one<{ r: Record<string, number> }>(q, 'select public.import_app_data($1::jsonb) as r', [payload])).r,
    );
    expect(out).toMatchObject({
      categories: data.categories.length,
      tags: data.tags.length,
      accounts: data.accounts.length,
      cards: data.cards.length,
      debts: data.debts.length,
      investments: data.investments.length,
      goals: data.goals.length,
      transactions: data.transactions.length,
      goalContributions: data.goalContributions.length,
      transfers: data.transfers.length,
      balanceAdjustments: data.balanceAdjustments.length,
      invoicePayments: data.invoicePayments.length,
    });
    expect(data.transactions.length).toBeGreaterThan(50);
    expect(await counts(id, 'select count(*)::int n from public.transactions')).toBe(data.transactions.length);
    expect(await counts(id, 'select count(*)::int n from public.categories')).toBe(data.categories.length);
    // Somas e fatura de cada compra no crédito idênticas às do JSON.
    const sum = data.transactions.reduce((s, t) => s + t.amount, 0);
    expect(await counts(id, 'select sum(amount)::int n from public.transactions')).toBe(sum);
    const credit = data.transactions.filter((t) => t.paymentMethod === 'credit');
    expect(credit.length).toBeGreaterThan(0);
    const dbCredit = await asUser(db, id, (q) =>
      rows<{ invoice_month: string }>(q, 'select invoice_month from public.transactions where payment_method = $1', [
        'credit',
      ]),
    );
    expect(dbCredit).toHaveLength(credit.length);
    // Tags e vínculos de metas.
    const tagLinks = data.transactions.reduce((s, t) => s + t.tagIds.length, 0);
    expect(await counts(id, 'select count(*)::int n from public.transaction_tags')).toBe(tagLinks);
    const goalLinks = data.goals.reduce((s, g) => s + (g.linkedInvestmentIds?.length ?? 0), 0);
    expect(await counts(id, 'select count(*)::int n from public.goal_investments')).toBe(goalLinks);
    // O contador de parcelas pagas da dívida veio do JSON e bate com os lançamentos pagos.
    const debts = await asUser(db, id, (q) =>
      rows<{ installments_paid: number; paid: number }>(
        q,
        `select d.installments_paid, (select count(*)::int from public.transactions t where t.debt_id = d.id and t.status = 'paid') as paid from public.debts d`,
      ),
    );
    for (const d of debts) expect(d.installments_paid).toBeGreaterThanOrEqual(d.paid);
  });

  it('segunda importação na mesma conta é conflito, com a mensagem exata', async () => {
    const id = await createUser(db);
    await asUser(db, id, (q) => q.query('select public.import_app_data($1::jsonb)', [payload]));
    const e = await asUser(db, id, (q) => sqlError(q.query('select public.import_app_data($1::jsonb)', [payload])));
    expect(e).toMatchObject({
      code: 'P0C01',
      message: 'Sua conta já tem dados. A importação só funciona numa conta vazia.',
    });
  });

  it('conta que já tem uma conta bancária não importa; nada é gravado pela metade', async () => {
    const p = await createPerson(db);
    const before = await counts(p.id, 'select count(*)::int n from public.categories');
    const e = await asUser(db, p.id, (q) => sqlError(q.query('select public.import_app_data($1::jsonb)', [payload])));
    expect(e.code).toBe('P0C01');
    expect(await counts(p.id, 'select count(*)::int n from public.categories')).toBe(before);
  });

  it('duas pessoas podem importar o mesmo arquivo (ids são regerados por conta)', async () => {
    const one1 = await createUser(db);
    const two = await createUser(db);
    await asUser(db, one1, (q) => q.query('select public.import_app_data($1::jsonb)', [payload]));
    await asUser(db, two, (q) => q.query('select public.import_app_data($1::jsonb)', [payload]));
    expect(await counts(two, 'select count(*)::int n from public.transactions')).toBe(data.transactions.length);
  });

  it('JSON que quebra uma regra desfaz tudo', async () => {
    const id = await createUser(db);
    const broken = { ...data, transactions: [...data.transactions, { ...data.transactions[0], id: 'x', amount: -5 }] };
    const e = await asUser(db, id, (q) =>
      sqlError(q.query('select public.import_app_data($1::jsonb)', [JSON.stringify(broken)])),
    );
    expect(e.code).toBe('23514');
    expect(await counts(id, 'select count(*)::int n from public.accounts')).toBe(0);
    // As categorias padrão do cadastro continuam lá (o delete foi desfeito junto).
    expect(await counts(id, 'select count(*)::int n from public.categories')).toBe(14);
  });

  it('exige login', async () => {
    const e = await sqlError(db.query('select public.import_app_data($1::jsonb)', [payload]));
    expect(e.code).toBe('28000');
  });
});
