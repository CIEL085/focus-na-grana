import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { call, createPerson, createTx, type Person } from './fixtures';
import { asUser, createTestDb, sqlError } from './pglite';

/** `p_today`: o chamador informa o "hoje" (padrão: a data do servidor no fuso da pessoa). */
describe('"hoje" injetável nas RPCs', () => {
  let db: PGlite;
  let p: Person;
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('pay_invoice: a fatura só fecha no dia 25, mesmo que o servidor esteja em outra data', async () => {
    await createTx(db, p, [
      {
        kind: 'variable',
        amount: 7000,
        date: '2020-06-10',
        description: 'Compra',
        category_id: p.expense,
        payment_method: 'credit',
        card_id: p.card,
      },
    ]);
    // "hoje" = 20/06/2020: o fechamento (25/06) ainda não chegou
    const early = await run((q) =>
      sqlError(
        q.query('select public.pay_invoice($1, $2, $3, null, null, $4)', [p.card, '2020-06', p.account, '2020-06-20']),
      ),
    );
    expect(early).toMatchObject({ code: 'P0C01' });
    // "hoje" = 26/06/2020: fechou; a data do pagamento padrão é o "hoje" informado
    const paid = await call<{ date: string }>(db, p.id, 'select public.pay_invoice($1, $2, $3, null, null, $4)', [
      p.card,
      '2020-06',
      p.account,
      '2020-06-26',
    ]);
    expect(paid.date).toBe('2020-06-26');
  });

  it('transfer_between_accounts: data futura é relativa ao "hoje" informado', async () => {
    const future = await run((q) =>
      sqlError(
        q.query('select public.transfer_between_accounts($1, $2, 100, $3, null, $4)', [
          p.account,
          p.account2,
          '2030-01-02',
          '2030-01-01',
        ]),
      ),
    );
    expect(future).toMatchObject({ code: 'P0V01', hint: 'date' });
    const ok = await call<{ date: string }>(
      db,
      p.id,
      'select public.transfer_between_accounts($1, $2, 100, null, null, $3)',
      [p.account, p.account2, '2030-01-01'],
    );
    expect(ok.date).toBe('2030-01-01');
  });

  it('create_debt: o primeiro vencimento parte do "hoje" informado', async () => {
    const debt = await call<{ id: string }>(db, p.id, 'select public.create_debt($1::jsonb, $2)', [
      JSON.stringify({
        name: 'Empréstimo',
        type: 'loan',
        installment_amount: 10000,
        installments_total: 3,
        due_day: 15,
        category_id: p.expense,
      }),
      '2030-03-20',
    ]);
    const dates = await run(async (q) =>
      (
        await q.query<{ d: string }>(
          'select date::text as d from public.transactions where debt_id = $1 order by date',
          [debt.id],
        )
      ).rows.map((r) => r.d),
    );
    expect(dates).toEqual(['2030-04-15', '2030-05-15', '2030-06-15']);
  });

  it('add_goal_contribution e duplicate_goal respeitam o "hoje" informado', async () => {
    const goal = await call<{ id: string }>(db, p.id, 'select public.create_goal($1::jsonb)', [
      JSON.stringify({
        name: 'Viagem',
        target_amount: 100000,
        deadline: '2031-12-31',
        start_date: '2030-01-01',
        kind: 'trip',
        icon: 'Plane',
        color: '#112233',
        funding_mode: 'manual',
      }),
    ]);
    const future = await run((q) =>
      sqlError(
        q.query('select public.add_goal_contribution($1, 500, $2, null, $3)', [goal.id, '2030-02-02', '2030-02-01']),
      ),
    );
    expect(future).toMatchObject({ code: 'P0V01', hint: 'date' });
    const copy = await call<{ start_date: string }>(db, p.id, 'select public.duplicate_goal($1, $2)', [
      goal.id,
      '2030-02-01',
    ]);
    expect(copy.start_date).toBe('2030-02-01');
  });
});
