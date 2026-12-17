import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { call, createPerson, createTx, dayFromToday, type Person } from './fixtures';
import { asUser, createTestDb, one, rows, sqlError } from './pglite';

type Row = Record<string, unknown>;

describe('RPCs de cartões e contas', () => {
  let db: PGlite;
  let p: Person;
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);
  const credit = (extra: Row = {}): Row => ({
    kind: 'variable',
    amount: 7000,
    date: '2025-06-10',
    description: 'Compra',
    category_id: p.expense,
    payment_method: 'credit',
    card_id: p.card,
    ...extra,
  });
  const balance = (account: string, date?: string) =>
    run(
      async (q) =>
        (
          await one<{ b: string }>(
            q,
            'select private.account_balance_at($1, coalesce($2::date, private.user_today())) as b',
            [account, date ?? null],
          )
        ).b,
    );

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  describe('pay_invoice', () => {
    it('paga o total, marca as compras como pagas e tira o dinheiro da conta', async () => {
      await createTx(db, p, [credit({ amount: 7000 }), credit({ amount: 3000 })]);
      const before = Number(await balance(p.account));
      const pay = await call<Row>(db, p.id, 'select public.pay_invoice($1, $2, $3)', [p.card, '2025-06', p.account]);
      expect(pay).toMatchObject({ amount: 10000, invoice_month: '2025-06', account_id: p.account });
      const paid = await run((q) =>
        rows(q, "select status from public.transactions where card_id = $1 and invoice_month = '2025-06'", [p.card]),
      );
      expect(paid.every((t) => t.status === 'paid')).toBe(true);
      expect(Number(await balance(p.account))).toBe(before - 10000);
    });

    it('a segunda vez é conflito; insert direto também não passa (único)', async () => {
      const again = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3)', [p.card, '2025-06', p.account])),
      );
      expect(again).toMatchObject({ code: 'P0C01', message: 'Esta fatura já foi paga.' });
      const direct = await run((q) =>
        sqlError(
          q.query(
            `insert into public.invoice_payments (card_id, account_id, invoice_month, amount, date) values ($1, $2, '2025-06', 1, '2025-07-01')`,
            [p.card, p.account],
          ),
        ),
      );
      expect(direct).toMatchObject({ code: '23505', constraint: 'invoice_payments_card_id_invoice_month_key' });
    });

    it('confere o total esperado, a data, fatura aberta e fatura vazia', async () => {
      await createTx(db, p, [credit({ date: '2025-07-10', amount: 7000 })]);
      const mismatch = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3, null, $4)', [p.card, '2025-07', p.account, 6000])),
      );
      expect(mismatch).toMatchObject({
        code: 'P0V01',
        hint: 'expectedAmount',
        message: 'O total desta fatura mudou para R$ 70,00. Confira o novo valor e confirme de novo.',
      });
      const future = await dayFromToday(db, 3);
      const late = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3, $4)', [p.card, '2025-07', p.account, future])),
      );
      expect(late).toMatchObject({ hint: 'date', message: 'A data do pagamento não pode ser futura.' });
      const early = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3, $4)', [p.card, '2025-07', p.account, '2025-07-01'])),
      );
      expect(early).toMatchObject({ hint: 'date', message: 'A data do pagamento não pode ser antes do fechamento.' });
      const empty = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3)', [p.card, '2025-05', p.account])),
      );
      expect(empty).toMatchObject({ code: 'P0C01', message: 'Esta fatura não tem lançamentos.' });
      const open = await one<{ m: string }>(db, 'select private.invoice_month_for(private.user_today(), 25) as m');
      const notClosed = await run((q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3)', [p.card, open.m, p.account])),
      );
      expect(notClosed).toMatchObject({
        code: 'P0C01',
        message: 'A fatura ainda não fechou: só dá para pagar depois do fechamento.',
      });
      const ok = await call<Row>(db, p.id, 'select public.pay_invoice($1, $2, $3, $4, $5)', [
        p.card,
        '2025-07',
        p.account,
        '2025-07-26',
        7000,
      ]);
      expect(ok).toMatchObject({ amount: 7000, date: '2025-07-26' });
    });

    it('cartão e conta de outra pessoa são "não encontrados"', async () => {
      const other = await createPerson(db);
      const e = await asUser(db, other.id, (q) =>
        sqlError(q.query('select public.pay_invoice($1, $2, $3)', [p.card, '2025-06', other.account])),
      );
      expect(e).toMatchObject({ code: 'P0N01', hint: 'Cartão' });
    });
  });

  describe('update_card', () => {
    it('só mudar apelido não cria regra', async () => {
      const card = await call<Row>(db, p.id, 'select public.update_card($1, $2::jsonb)', [
        p.card,
        JSON.stringify({ nickname: 'Aurora Gold' }),
      ]);
      expect(card).toMatchObject({ nickname: 'Aurora Gold', closing_day: 25, rules: null });
    });

    it('mudar o fechamento grava o histórico e reclassifica só as faturas abertas', async () => {
      // Compra de hoje (fatura aberta) e compra antiga numa fatura já paga (2025-06, paga acima).
      const [today] = await createTx(db, p, [credit({ date: await dayFromToday(db, 0), amount: 1234 })]);
      const card = await call<{ rules: Row[]; closing_day: number; due_day: number }>(
        db,
        p.id,
        'select public.update_card($1, $2::jsonb)',
        [p.card, JSON.stringify({ closing_day: 28, due_day: 10 })],
      );
      expect(card).toMatchObject({ closing_day: 28, due_day: 10 });
      expect(card.rules).toHaveLength(2);
      expect(card.rules[0]).toMatchObject({ from_invoice_month: '0001-01', closing_day: 25, due_day: 5 });
      expect(card.rules[1]).toMatchObject({ closing_day: 28, due_day: 10 });
      const paidOld = await run((q) =>
        one(q, "select invoice_month from public.transactions where card_id = $1 and date = '2025-06-10' limit 1", [
          p.card,
        ]),
      );
      expect(paidOld.invoice_month).toBe('2025-06');
      // A fatura de hoje foi recalculada pela regra nova (dia de hoje < 28 cai no próprio mês, a menos que passe de 28).
      const after = await run((q) =>
        one<{ invoice_month: string; expected: string }>(
          q,
          `select invoice_month, private.invoice_month_for(date, 28) as expected from public.transactions where id = $1`,
          [(today as Row).id],
        ),
      );
      expect(after.invoice_month).toBe(after.expected);
      // Faturas anteriores continuam com a regra antiga (fechamento 25).
      const closing = await run((q) =>
        one<{ d: string }>(q, "select private.invoice_closing_date($1, '2025-06')::text as d", [p.card]),
      );
      expect(closing.d).toBe('2025-06-25');
    });

    it('valida os campos', async () => {
      const e = await run((q) =>
        sqlError(q.query('select public.update_card($1, $2::jsonb)', [p.card, JSON.stringify({ last4: '12345' })])),
      );
      expect(e).toMatchObject({ code: 'P0V01', hint: 'last4', message: 'Informe apenas os 4 últimos dígitos.' });
      const nf = await run((q) =>
        sqlError(q.query('select public.update_card($1, $2::jsonb)', ['00000000-0000-4000-8000-000000000001', '{}'])),
      );
      expect(nf.code).toBe('P0N01');
    });

    it('cartão com lançamentos não pode ser apagado (FK)', async () => {
      const e = await run((q) => sqlError(q.query('delete from public.cards where id = $1', [p.card])));
      expect(e.code).toBe('23503');
      expect(['transactions_card_fk', 'invoice_payments_card_fk']).toContain(e.constraint);
    });
  });

  describe('contas', () => {
    it('transferência move o saldo e valida as contas', async () => {
      const a = Number(await balance(p.account));
      const b = Number(await balance(p.account2));
      const t = await call<Row>(db, p.id, 'select public.transfer_between_accounts($1, $2, $3, null, $4)', [
        p.account,
        p.account2,
        2500,
        'Reserva',
      ]);
      expect(t).toMatchObject({ amount: 2500, note: 'Reserva' });
      expect(Number(await balance(p.account))).toBe(a - 2500);
      expect(Number(await balance(p.account2))).toBe(b + 2500);

      const same = await run((q) =>
        sqlError(q.query('select public.transfer_between_accounts($1, $1, 100)', [p.account])),
      );
      expect(same).toMatchObject({ code: 'P0V01', hint: 'toAccountId', message: 'Escolha contas diferentes.' });
      const future = await dayFromToday(db, 5);
      const late = await run((q) =>
        sqlError(q.query('select public.transfer_between_accounts($1, $2, 100, $3)', [p.account, p.account2, future])),
      );
      expect(late).toMatchObject({ hint: 'date', message: 'A transferência não pode ter data futura.' });
      const zero = await run((q) =>
        sqlError(q.query('select public.transfer_between_accounts($1, $2, 0)', [p.account, p.account2])),
      );
      expect(zero).toMatchObject({ hint: 'amount' });
      const origin = await run((q) =>
        sqlError(
          q.query('select public.transfer_between_accounts($1, $2, 100)', [
            '00000000-0000-4000-8000-000000000001',
            p.account2,
          ]),
        ),
      );
      expect(origin).toMatchObject({ code: 'P0N01', hint: 'Conta de origem' });
      await run((q) => q.query('update public.accounts set archived = true where id = $1', [p.account2]));
      const archived = await run((q) =>
        sqlError(q.query('select public.transfer_between_accounts($1, $2, 100)', [p.account, p.account2])),
      );
      expect(archived).toMatchObject({
        code: 'P0C01',
        message: 'Não é possível transferir de ou para uma conta arquivada.',
      });
      await run((q) => q.query('update public.accounts set archived = false where id = $1', [p.account2]));
    });

    it('ajuste de saldo grava a diferença com sinal', async () => {
      const current = Number(await balance(p.account));
      const adj = await call<Row>(db, p.id, 'select public.adjust_account_balance($1, $2)', [
        p.account,
        current - 4000,
      ]);
      expect(adj.amount).toBe(-4000);
      expect(Number(await balance(p.account))).toBe(current - 4000);
      const same = await run((q) =>
        sqlError(q.query('select public.adjust_account_balance($1, $2)', [p.account, current - 4000])),
      );
      expect(same).toMatchObject({
        code: 'P0V01',
        hint: 'actualBalance',
        message: 'O saldo informado já é o saldo atual.',
      });
    });
  });
});
