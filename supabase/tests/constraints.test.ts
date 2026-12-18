import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createPerson, type Person } from './fixtures';
import { asUser, createTestDb, sqlError } from './pglite';

describe('restrições do banco (valem também para quem grava direto no REST)', () => {
  let db: PGlite;
  let p: Person;
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);
  const fail = (sql: string, params: unknown[] = []) => run((q) => sqlError(q.query(sql, params)));
  const insertTx = (cols: string, vals: string, params: unknown[]) =>
    fail(
      `insert into public.transactions (kind, amount, date, description, category_id, ${cols}) values ('variable', $1, '2026-01-10', 'x', $2, ${vals})`,
      params,
    );

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('valor negativo ou zero', async () => {
    for (const amount of [-1, 0]) {
      const e = await insertTx('payment_method, account_id, status', `'pix', $3, 'paid'`, [
        amount,
        p.expense,
        p.account,
      ]);
      expect(e).toMatchObject({ code: '23514', constraint: 'transactions_amount_check' });
    }
    const acc = await fail(
      `insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture) values ('x', 'y', 'visa', '1234', -1, 1, 2, 'black')`,
    );
    expect(acc.code).toBe('23514');
    const inv = await fail(
      `insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity) values ('x', 'cdb', 'y', -5, 1, '2026-01-01', 'daily')`,
    );
    expect(inv.code).toBe('23514');
  });

  it('crédito sem cartão, com conta ou sem fatura', async () => {
    const noCard = await insertTx('payment_method, status, invoice_month', `'credit', 'pending', '2026-01'`, [
      100,
      p.expense,
    ]);
    expect(noCard).toMatchObject({ code: '23514', constraint: 'transactions_credit_check' });
    const withAccount = await insertTx(
      'payment_method, card_id, account_id, status, invoice_month',
      `'credit', $3, $4, 'pending', '2026-01'`,
      [100, p.expense, p.card, p.account],
    );
    expect(withAccount).toMatchObject({ code: '23514', constraint: 'transactions_credit_check' });
    const noInvoice = await insertTx('payment_method, card_id, status', `'credit', $3, 'pending'`, [
      100,
      p.expense,
      p.card,
    ]);
    expect(noInvoice).toMatchObject({ code: '23514', constraint: 'transactions_credit_check' });
    const debitWithCard = await insertTx('payment_method, card_id, account_id, status', `'pix', $3, $4, 'paid'`, [
      100,
      p.expense,
      p.card,
      p.account,
    ]);
    expect(debitWithCard.code).toBe('23514');
    const paidNoAccount = await insertTx('payment_method, status', `'pix', 'paid'`, [100, p.expense]);
    expect(paidNoAccount).toMatchObject({ code: '23514', constraint: 'transactions_paid_account_check' });
  });

  it('formato de campos: last4, mês, data, cor e enums', async () => {
    const card = (last4: string) =>
      fail(
        `insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture) values ('x', 'y', 'visa', $1, 100, 1, 2, 'black')`,
        [last4],
      );
    expect(await card('12345')).toMatchObject({ code: '23514', constraint: 'cards_last4_check' });
    expect((await card('12a4')).code).toBe('23514');
    expect((await card('123')).code).toBe('23514');
    const month = await insertTx(
      'payment_method, card_id, status, invoice_month',
      `'credit', $3, 'pending', '2026-13'`,
      [100, p.expense, p.card],
    );
    expect(month.code).toBe('23514');
    const kind = await fail(
      `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status) values ('outro', 1, '2026-01-01', 'x', $1, 'pix', $2, 'paid')`,
      [p.expense, p.account],
    );
    expect(kind.code).toBe('23514');
    const color = await fail(
      `insert into public.accounts (name, type, color, icon) values ('x', 'checking', 'vermelho', 'X')`,
    );
    expect(color.code).toBe('23514');
    const day = await fail(
      `insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture) values ('x', 'y', 'visa', '1234', 100, 32, 2, 'black')`,
    );
    expect(day.code).toBe('23514');
    const date = await fail(
      `insert into public.transfers (from_account_id, to_account_id, amount, date) values ($1, $2, 1, '2026-02-30')`,
      [p.account, p.account2],
    );
    expect(date.code).toBe('22008');
  });

  it('nomes e valores únicos', async () => {
    await run((q) => q.query(`insert into public.tags (name, color) values ('Churrasco', '#112233')`));
    const dup = await fail(`insert into public.tags (name, color) values ('CHURRASCO', '#112233')`);
    expect(dup).toMatchObject({ code: '23505', constraint: 'tags_user_id_lower_name_key' });
    const transfer = await fail(
      `insert into public.transfers (from_account_id, to_account_id, amount, date) values ($1, $1, 1, '2026-01-01')`,
      [p.account],
    );
    expect(transfer).toMatchObject({ code: '23514', constraint: 'transfers_accounts_check' });
    const adj = await fail(
      `insert into public.balance_adjustments (account_id, amount, date) values ($1, 0, '2026-01-01')`,
      [p.account],
    );
    expect(adj.code).toBe('23514');
  });

  it('parcelas: n e total juntos, n até o total', async () => {
    const e = await insertTx('payment_method, account_id, status, installment_n', `'pix', $3, 'paid', 1`, [
      100,
      p.expense,
      p.account,
    ]);
    expect(e).toMatchObject({ code: '23514', constraint: 'transactions_installment_check' });
  });

  it('fuso horário e categoria sem tipo trocado são conferidos no banco', async () => {
    const tz = await fail(`update public.profiles set timezone = 'Lugar/Nenhum'`);
    expect(tz).toMatchObject({ code: 'P0V01', hint: 'timezone' });
    const month = await fail(`update public.profiles set month_start_day = 29`);
    expect(month.code).toBe('23514');
  });

  it('apagar categoria, conta ou cartão com lançamentos é barrado (FK)', async () => {
    await run((q) =>
      q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status) values ('variable', 100, '2026-01-01', 'x', $1, 'pix', $2, 'paid')`,
        [p.expense, p.account],
      ),
    );
    expect((await fail('delete from public.categories where id = $1', [p.expense])).code).toBe('23503');
    expect((await fail('delete from public.accounts where id = $1', [p.account])).code).toBe('23503');
  });
});
