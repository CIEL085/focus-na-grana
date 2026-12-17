import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { call, createPerson, dayFromToday, type Person } from './fixtures';
import { asUser, createTestDb, one, rows, sqlError } from './pglite';

type Row = Record<string, unknown>;

describe('RPCs de dívidas', () => {
  let db: PGlite;
  let p: Person;
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);
  const debt = (extra: Row = {}): Row => ({
    name: 'Financiamento do notebook',
    type: 'installment',
    installment_amount: 20000,
    installments_total: 4,
    due_day: 10,
    category_id: p.expense,
    ...extra,
  });

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('create_debt gera as parcelas restantes como lançamentos pendentes', async () => {
    const d = await call<Row>(db, p.id, 'select public.create_debt($1::jsonb)', [
      JSON.stringify(debt({ installments_paid: 1 })),
    ]);
    expect(d).toMatchObject({ total_amount: 80000, installments_paid: 1, installments_total: 4 });
    const txs = await run((q) =>
      rows<Row>(q, 'select * from public.transactions where debt_id = $1 order by date', [d.id]),
    );
    expect(txs).toHaveLength(3);
    expect(txs.map((t) => t.installment_n)).toEqual([2, 3, 4]);
    expect(txs.every((t) => t.status === 'pending' && t.kind === 'fixed' && t.amount === 20000)).toBe(true);
  });

  it('pagar a parcela atualiza o contador por trigger e a dívida quita', async () => {
    const d = await call<Row>(db, p.id, 'select public.create_debt($1::jsonb)', [
      JSON.stringify(debt({ installments_total: 2 })),
    ]);
    const r1 = await call<{ debt: Row; transaction: Row }>(db, p.id, 'select public.pay_debt_installment($1, $2)', [
      d.id,
      p.account,
    ]);
    expect(r1.debt.installments_paid).toBe(1);
    expect(r1.transaction).toMatchObject({ status: 'paid', account_id: p.account });
    const r2 = await call<{ debt: Row }>(db, p.id, 'select public.pay_debt_installment($1, $2)', [d.id, p.account]);
    expect(r2.debt.installments_paid).toBe(2);
    const e = await run((q) => sqlError(q.query('select public.pay_debt_installment($1, $2)', [d.id, p.account])));
    expect(e).toMatchObject({ code: 'P0C01', message: 'Esta dívida já está quitada.' });
    // Voltar uma parcela para pendente desce o contador.
    const tx = await run((q) =>
      one<{ id: string }>(q, 'select id from public.transactions where debt_id = $1 limit 1', [d.id]),
    );
    await call(db, p.id, 'select public.mark_transaction_pending($1)', [tx.id]);
    const after = await run((q) =>
      one<{ installments_paid: number }>(q, 'select installments_paid from public.debts where id = $1', [d.id]),
    );
    expect(after.installments_paid).toBe(1);
  });

  it('dívida recorrente gera 12 meses', async () => {
    const d = await call<Row>(db, p.id, 'select public.create_debt($1::jsonb)', [
      JSON.stringify(debt({ type: 'recurring', installments_total: 0, name: 'Plano de saúde' })),
    ]);
    const n = await run((q) =>
      one<{ n: number }>(q, 'select count(*)::int n from public.transactions where debt_id = $1', [d.id]),
    );
    expect(n.n).toBe(12);
  });

  it('update_debt acerta as parcelas pendentes; remove_debt apaga as pendentes e solta as pagas', async () => {
    const d = await call<Row>(db, p.id, 'select public.create_debt($1::jsonb)', [
      JSON.stringify(debt({ name: 'Cursinho' })),
    ]);
    await call(db, p.id, 'select public.pay_debt_installment($1, $2)', [d.id, p.account]);
    const up = await call<Row>(db, p.id, 'select public.update_debt($1, $2::jsonb)', [
      d.id,
      JSON.stringify({ installment_amount: 25000, installments_total: 6 }),
    ]);
    expect(up).toMatchObject({ installment_amount: 25000, installments_total: 6 });
    const pending = await run((q) =>
      rows<Row>(q, `select amount from public.transactions where debt_id = $1 and status = 'pending'`, [d.id]),
    );
    expect(pending).toHaveLength(5);
    expect(pending.every((t) => t.amount === 25000)).toBe(true);
    await call(db, p.id, 'select public.remove_debt($1)', [d.id]);
    const left = await run((q) =>
      rows<Row>(q, 'select status, debt_id from public.transactions where description like $1', ['%Cursinho%']),
    );
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ status: 'paid', debt_id: null });
  });

  it('valida', async () => {
    const e = await run((q) =>
      sqlError(q.query('select public.create_debt($1::jsonb)', [JSON.stringify(debt({ installments_paid: 9 }))])),
    );
    expect(e).toMatchObject({
      code: 'P0V01',
      hint: 'installmentsPaid',
      message: 'Parcelas pagas não podem passar do total.',
    });
    const cat = await run((q) =>
      sqlError(q.query('select public.create_debt($1::jsonb)', [JSON.stringify(debt({ category_id: p.income }))])),
    );
    expect(cat).toMatchObject({ hint: 'categoryId', message: 'Escolha uma categoria de despesa.' });
    const nf = await run((q) =>
      sqlError(q.query('select public.remove_debt($1)', ['00000000-0000-4000-8000-000000000001'])),
    );
    expect(nf).toMatchObject({ code: 'P0N01', hint: 'Dívida' });
  });
});

describe('RPCs de metas e categorias', () => {
  let db: PGlite;
  let p: Person;
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);
  const goal = (extra: Row = {}): Row => ({
    name: 'Viagem',
    target_amount: 100000,
    deadline: '2030-01-01',
    kind: 'trip',
    icon: 'Plane',
    color: '#336699',
    funding_mode: 'manual',
    ...extra,
  });
  const mk = (extra: Row = {}) =>
    call<Row>(db, p.id, 'select public.create_goal($1::jsonb)', [JSON.stringify(goal(extra))]);

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('create_goal: prioridade automática, marcos padrão e status efetivo', async () => {
    const a = await mk({ name: 'Reserva' });
    const b = await mk({ name: 'Carro' });
    expect([a.priority, b.priority]).toEqual([1, 2]);
    expect(a).toMatchObject({ milestones: [25, 50, 75, 100], effective_status: 'active', linked_investment_ids: [] });
    const done = await mk({ name: 'Já batida', initial_amount: 100000 });
    expect(done.effective_status).toBe('done');
  });

  it('aporte: soma, avisa conclusão e só vale em meta ativa', async () => {
    const g = await mk({ name: 'Notebook', target_amount: 10000 });
    const r1 = await call<Row>(db, p.id, 'select public.add_goal_contribution($1, $2, null, $3)', [
      g.id,
      4000,
      'primeiro',
    ]);
    expect(r1).toMatchObject({ before_current: 0, after_current: 4000, target: 10000, completed: false });
    const r2 = await call<Row>(db, p.id, 'select public.add_goal_contribution($1, $2)', [g.id, 6000]);
    expect(r2).toMatchObject({ before_current: 4000, after_current: 10000, completed: true });
    const zero = await run((q) => sqlError(q.query('select public.add_goal_contribution($1, 0)', [g.id])));
    expect(zero).toMatchObject({ code: 'P0V01', hint: 'amount' });
    const paused = await mk({ name: 'Pausada' });
    await call(db, p.id, 'select public.pause_goal($1)', [paused.id]);
    const e = await run((q) => sqlError(q.query('select public.add_goal_contribution($1, 100)', [paused.id])));
    expect(e).toMatchObject({ code: 'P0C01', message: 'Só metas ativas recebem aportes.' });
    const future = await dayFromToday(db, 3);
    const open = await mk({ name: 'Aberta' });
    const late = await run((q) =>
      sqlError(q.query('select public.add_goal_contribution($1, 100, $2)', [open.id, future])),
    );
    expect(late).toMatchObject({ code: 'P0V01', hint: 'date' });
  });

  it('pausar, retomar, arquivar (libera a prioridade) e duplicar', async () => {
    const g = await mk({ name: 'Ciclo' });
    expect((await call<Row>(db, p.id, 'select public.pause_goal($1)', [g.id])).effective_status).toBe('paused');
    expect((await call<Row>(db, p.id, 'select public.resume_goal($1)', [g.id])).effective_status).toBe('active');
    const again = await run((q) => sqlError(q.query('select public.resume_goal($1)', [g.id])));
    expect(again).toMatchObject({ code: 'P0C01', message: 'Esta meta já está ativa.' });
    const arch = await call<Row>(db, p.id, 'select public.archive_goal($1)', [g.id]);
    expect(arch.effective_status).toBe('archived');
    const copy = await call<Row>(db, p.id, 'select public.duplicate_goal($1)', [g.id]);
    expect(copy.id).not.toBe(g.id);
    expect(copy.effective_status).toBe('active');
  });

  it('reorder_goals troca as prioridades sem bater na restrição única', async () => {
    const all = await run((q) => rows<{ id: string }>(q, 'select id from public.goals order by priority'));
    const reversed = [...all].reverse().map((g) => g.id);
    const out = await call<Row[]>(db, p.id, 'select public.reorder_goals($1::uuid[])', [reversed]);
    expect(out.map((g) => g.id)).toEqual(reversed);
    expect(out.filter((g) => g.status !== 'archived').map((g) => g.priority)).toHaveLength(out.length - 1);
    const dup = await run((q) =>
      sqlError(
        q.query(
          `update public.goals set priority = (select min(priority) from public.goals where status <> 'archived') where status <> 'archived' and priority = (select max(priority) from public.goals where status <> 'archived')`,
        ),
      ),
    );
    expect(dup).toMatchObject({ code: '23505', constraint: 'goals_user_id_priority_key' });
  });

  it('meta de investimentos vinculados: o progresso vem do investimento e o investimento é protegido', async () => {
    const inv = await run((q) =>
      one<{ id: string }>(
        q,
        `insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity)
        values ('CDB Exemplo', 'cdb', 'Banco Exemplo', 5000, 6000, '2026-01-01', 'daily') returning id`,
      ),
    );
    const g = await mk({
      name: 'Vinculada',
      funding_mode: 'linkedInvestments',
      linked_investment_ids: [inv.id],
      target_amount: 6000,
    });
    expect(g.linked_investment_ids).toEqual([inv.id]);
    expect(g.effective_status).toBe('done');
    const del = await run((q) => sqlError(q.query('delete from public.investments where id = $1', [inv.id])));
    expect(del.code).toBe('P0C01');
  });

  it('reorder_categories e troca de tipo de categoria com lançamentos', async () => {
    const cats = await run((q) => rows<{ id: string }>(q, `select id from public.categories order by position`));
    const reversed = [...cats].reverse().map((c) => c.id);
    const out = await call<Row[]>(db, p.id, 'select public.reorder_categories($1::uuid[])', [reversed]);
    expect(out.map((c) => c.id)).toEqual(reversed);
    expect(out.map((c) => c.position)).toEqual(out.map((_, i) => i));
    await run((q) =>
      q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status)
        values ('variable', 100, '2026-01-01', 'x', $1, 'pix', $2, 'paid')`,
        [p.expense, p.account],
      ),
    );
    const e = await run((q) =>
      sqlError(q.query(`update public.categories set kind = 'income' where id = $1`, [p.expense])),
    );
    expect(e.code).toBe('P0C01');
  });
});
