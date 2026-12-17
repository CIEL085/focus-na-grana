import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { call, createPerson, createTx, type Person } from './fixtures';
import { asAnon, asService, asUser, createTestDb, one, rows, sqlError } from './pglite';

type Row = Record<string, unknown>;

/** Tabelas da pessoa (todas com `user_id`, menos `profiles`, que usa `id`). */
const TABLES = [
  'profiles',
  'accounts',
  'cards',
  'card_rules',
  'categories',
  'tags',
  'debts',
  'transactions',
  'transaction_tags',
  'investments',
  'goals',
  'goal_investments',
  'goal_contributions',
  'transfers',
  'balance_adjustments',
  'invoice_payments',
] as const;

describe('RLS: duas contas, uma não enxerga nem mexe na outra', () => {
  let db: PGlite;
  let a: Person;
  let b: Person;
  let aGoal: string;
  let aDebt: string;
  let aTx: string;
  const asA = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, a.id, fn);
  const asB = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, b.id, fn);

  beforeAll(async () => {
    db = await createTestDb();
    a = await createPerson(db, 'Pessoa A');
    b = await createPerson(db, 'Pessoa B');
    // Dados em TODAS as tabelas da pessoa A.
    const [credit] = await createTx(db, a, [
      {
        kind: 'variable',
        amount: 9000,
        date: '2025-06-10',
        description: 'Compra A',
        category_id: a.expense,
        payment_method: 'credit',
        card_id: a.card,
        tag_ids: [a.tag],
      },
    ]);
    aTx = String(credit?.id);
    await call(db, a.id, 'select public.pay_invoice($1, $2, $3)', [a.card, '2025-06', a.account]);
    await call(db, a.id, 'select public.update_card($1, $2::jsonb)', [a.card, JSON.stringify({ closing_day: 20 })]);
    await call(db, a.id, 'select public.transfer_between_accounts($1, $2, 500)', [a.account, a.account2]);
    await call(db, a.id, 'select public.adjust_account_balance($1, 12345)', [a.account]);
    const debt = await call<Row>(db, a.id, 'select public.create_debt($1::jsonb)', [
      JSON.stringify({
        name: 'Dívida A',
        type: 'installment',
        installment_amount: 1000,
        installments_total: 2,
        due_day: 5,
        category_id: a.expense,
      }),
    ]);
    aDebt = String(debt.id);
    const inv = await asA((q) =>
      one<{ id: string }>(
        q,
        `insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity)
        values ('CDB A', 'cdb', 'Banco Exemplo', 100, 100, '2026-01-01', 'daily') returning id`,
      ),
    );
    const goal = await call<Row>(db, a.id, 'select public.create_goal($1::jsonb)', [
      JSON.stringify({
        name: 'Meta A',
        target_amount: 5000,
        deadline: '2030-01-01',
        kind: 'trip',
        icon: 'Plane',
        color: '#112233',
        funding_mode: 'linkedInvestments',
        linked_investment_ids: [inv.id],
      }),
    ]);
    aGoal = String(goal.id);
    const manual = await call<Row>(db, a.id, 'select public.create_goal($1::jsonb)', [
      JSON.stringify({
        name: 'Meta manual A',
        target_amount: 5000,
        deadline: '2030-01-01',
        kind: 'trip',
        icon: 'Plane',
        color: '#112233',
        funding_mode: 'manual',
      }),
    ]);
    await call(db, a.id, 'select public.add_goal_contribution($1, 100)', [manual.id]);
  });
  afterAll(async () => {
    await db.close();
  });

  it('a pessoa A tem linhas em todas as tabelas (o teste não é vazio)', async () => {
    for (const t of TABLES) {
      const n = await asA((q) => one<{ n: number }>(q, `select count(*)::int n from public.${t}`));
      expect(n.n, t).toBeGreaterThan(0);
    }
  });

  it.each(TABLES)('B não lê, não altera e não apaga %s de A', async (t) => {
    const key = t === 'profiles' ? 'id' : 'user_id';
    expect(await asB((q) => rows(q, `select * from public.${t} where ${key} = $1`, [a.id]))).toHaveLength(0);
    // update/delete de linhas alheias afetam 0 linhas (a RLS filtra antes).
    const upd = await asB((q) => q.query(`update public.${t} set created_at = now() where ${key} = $1`, [a.id]));
    expect(upd.affectedRows).toBe(0);
    const del = await asB((q) => q.query(`delete from public.${t} where ${key} = $1`, [a.id]));
    expect(del.affectedRows).toBe(0);
    // Nada mudou para A.
    const still = await asA((q) => one<{ n: number }>(q, `select count(*)::int n from public.${t}`));
    expect(still.n).toBeGreaterThan(0);
  });

  it('B não consegue inserir "em nome" de A (user_id alheio)', async () => {
    const e = await asB((q) =>
      sqlError(
        q.query(
          `insert into public.accounts (user_id, name, type, color, icon) values ($1, 'Invasora', 'checking', '#000000', 'X')`,
          [a.id],
        ),
      ),
    );
    expect(e.code).toBe('42501');
  });

  it('B não consegue referenciar ids de A (FK composta)', async () => {
    const cases: [string, unknown[]][] = [
      [
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status) values ('variable', 1, '2026-01-01', 'x', $1, 'pix', $2, 'paid')`,
        [b.expense, a.account],
      ],
      [
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status) values ('variable', 1, '2026-01-01', 'x', $1, 'pix', $2, 'paid')`,
        [a.expense, b.account],
      ],
      [`insert into public.tags (name, color, category_id) values ('x', '#000000', $1)`, [a.expense]],
      [
        `insert into public.transfers (from_account_id, to_account_id, amount, date) values ($1, $2, 1, '2026-01-01')`,
        [b.account, a.account],
      ],
      [`insert into public.balance_adjustments (account_id, amount, date) values ($1, 1, '2026-01-01')`, [a.account]],
      [
        `insert into public.card_rules (card_id, from_invoice_month, closing_day, due_day) values ($1, '2030-01', 1, 2)`,
        [a.card],
      ],
      [`insert into public.goal_contributions (goal_id, amount, date) values ($1, 1, '2026-01-01')`, [aGoal]],
      [`insert into public.transaction_tags (transaction_id, tag_id) values ($1, $2)`, [aTx, b.tag]],
      [`insert into public.transaction_tags (transaction_id, tag_id) values ($1, $2)`, [aTx, a.tag]],
    ];
    for (const [sql, params] of cases) {
      const e = await asB((q) => sqlError(q.query(sql, params)));
      // 23505: o par (transação, tag) de A já existe; só dá para acertar adivinhando dois uuids (122 bits cada).
      expect(['23503', '42501', '23505'], sql).toContain(e.code);
    }
  });

  it('B não opera as RPCs com ids de A (não encontrado)', async () => {
    const calls: [string, unknown[]][] = [
      ['select public.remove_transaction($1)', [aTx]],
      ['select public.update_transaction($1, $2::jsonb)', [aTx, '{"description":"x"}']],
      ['select public.mark_transaction_paid($1, $2)', [aTx, b.account]],
      ['select public.mark_transaction_pending($1)', [aTx]],
      ['select public.update_card($1, $2::jsonb)', [a.card, '{"nickname":"x"}']],
      ['select public.pay_invoice($1, $2, $3)', [a.card, '2025-06', b.account]],
      ['select public.transfer_between_accounts($1, $2, 1)', [a.account, b.account]],
      ['select public.adjust_account_balance($1, 1)', [a.account]],
      ['select public.update_debt($1, $2::jsonb)', [aDebt, '{"name":"x"}']],
      ['select public.remove_debt($1)', [aDebt]],
      ['select public.pay_debt_installment($1, $2)', [aDebt, b.account]],
      ['select public.update_goal($1, $2::jsonb)', [aGoal, '{"name":"x"}']],
      ['select public.add_goal_contribution($1, 1)', [aGoal]],
      ['select public.pause_goal($1)', [aGoal]],
      ['select public.archive_goal($1)', [aGoal]],
      ['select public.resume_goal($1)', [aGoal]],
      ['select public.duplicate_goal($1)', [aGoal]],
      ['select public.reorder_goals($1::uuid[])', [[aGoal]]],
      ['select public.reorder_categories($1::uuid[])', [[a.expense]]],
    ];
    for (const [sql, params] of calls) {
      const e = await asB((q) => sqlError(q.query(sql, params)));
      expect(e.code, sql).toMatch(/^P0N01$|^P0V01$|^P0C01$/);
      expect(e.message, sql).not.toContain(a.id);
    }
    // Item de lançamento apontando para recursos de A.
    const item = {
      kind: 'variable',
      amount: 100,
      date: '2026-01-01',
      description: 'x',
      payment_method: 'credit',
      card_id: a.card,
      category_id: b.expense,
    };
    const e1 = await asB((q) =>
      sqlError(q.query('select public.create_transactions($1::jsonb)', [JSON.stringify([item])])),
    );
    expect(e1.code).toMatch(/^P0/);
    const e2 = await asB((q) =>
      sqlError(
        q.query('select public.create_transactions($1::jsonb)', [
          JSON.stringify([{ ...item, payment_method: 'debit', card_id: null, account_id: a.account }]),
        ]),
      ),
    );
    expect(e2.code).toMatch(/^P0/);
    const e3 = await asB((q) =>
      sqlError(
        q.query('select public.create_debt($1::jsonb)', [
          JSON.stringify({
            name: 'x',
            type: 'installment',
            installment_amount: 1,
            installments_total: 1,
            due_day: 1,
            category_id: a.expense,
          }),
        ]),
      ),
    );
    expect(e3.code).toMatch(/^P0/);
    // Tudo de A continua igual.
    expect(await asA((q) => rows(q, 'select 1 from public.transactions where id = $1', [aTx]))).toHaveLength(1);
    expect(
      (await asA((q) => one<{ nickname: string }>(q, 'select nickname from public.cards where id = $1', [a.card])))
        .nickname,
    ).toBe('Cartão Aurora');
  });

  it('tips: só leitura para quem está logado', async () => {
    expect((await asB((q) => one<{ n: number }>(q, 'select count(*)::int n from public.tips'))).n).toBe(24);
    const e = await asB((q) => sqlError(q.query(`update public.tips set title = 'x'`)));
    expect(e.code).toBe('42501');
    const e2 = await asB((q) => sqlError(q.query(`delete from public.tips`)));
    expect(e2.code).toBe('42501');
  });

  it('visitante sem login não lê tabelas nem chama RPCs', async () => {
    for (const t of [...TABLES, 'tips']) {
      const e = await asAnon(db, (q) => sqlError(q.query(`select * from public.${t}`)));
      expect(e.code, t).toBe('42501');
    }
    for (const sql of [
      'select public.create_transactions($1::jsonb)',
      'select public.delete_account()',
      'select public.import_app_data($1::jsonb)',
    ]) {
      const e = await asAnon(db, (q) => sqlError(q.query(sql, sql.includes('$1') ? ['[]'] : [])));
      expect(e.code, sql).toBe('42501');
    }
    // As funções internas (schema private) não são chamáveis por visitante.
    const priv = await asAnon(db, (q) => sqlError(q.query('select private.user_today()')));
    expect(priv.code).toBe('42501');
  });

  it('service_role ignora a RLS (como o N8N)', async () => {
    const n = await asService(db, (q) =>
      one<{ n: number }>(q, 'select count(distinct user_id)::int n from public.accounts'),
    );
    expect(n.n).toBe(2);
  });

  it('perfil: cada um lê e edita só o próprio; não cria nem apaga', async () => {
    const own = await asB((q) => rows<{ id: string }>(q, 'select id from public.profiles'));
    expect(own.map((r) => r.id)).toEqual([b.id]);
    await asB((q) => q.query(`update public.profiles set display_name = 'Novo nome' where id = $1`, [b.id]));
    expect(
      (await asA((q) => one<{ display_name: string }>(q, 'select display_name from public.profiles'))).display_name,
    ).toBe('Pessoa A');
    const del = await asB((q) => q.query('delete from public.profiles'));
    expect(del.affectedRows).toBe(0);
    const bad = await asB((q) => sqlError(q.query(`update public.profiles set timezone = 'Marte/Olympus'`)));
    expect(bad).toMatchObject({ code: 'P0V01', hint: 'timezone' });
  });

  it('delete_account apaga só a conta de quem chama, com tudo dela', async () => {
    await asB((q) => q.query('select public.delete_account()'));
    expect(await asService(db, (q) => rows(q, 'select 1 from auth.users where id = $1', [b.id]))).toHaveLength(0);
    for (const t of TABLES) {
      const key = t === 'profiles' ? 'id' : 'user_id';
      expect(
        await asService(db, (q) => rows(q, `select 1 from public.${t} where ${key} = $1`, [b.id])),
        t,
      ).toHaveLength(0);
    }
    expect(
      (await asA((q) => one<{ n: number }>(q, 'select count(*)::int n from public.transactions'))).n,
    ).toBeGreaterThan(0);
  });
});
