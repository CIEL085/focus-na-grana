import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { call, createPerson, createTx, dayFromToday, type Person } from './fixtures';
import { asUser, createTestDb, one, rows, sqlError } from './pglite';

type Tx = Record<string, unknown>;

describe('RPCs de lançamentos', () => {
  let db: PGlite;
  let p: Person;
  const item = (extra: Tx = {}): Tx => ({
    kind: 'variable',
    amount: 5000,
    date: '2026-01-10',
    description: 'Mercado',
    category_id: p.expense,
    payment_method: 'debit',
    account_id: p.account,
    ...extra,
  });
  const credit = (extra: Tx = {}): Tx =>
    item({ payment_method: 'credit', account_id: null, card_id: p.card, ...extra });
  const run = <T>(fn: (q: PGlite) => Promise<T>) => asUser(db, p.id, fn);

  beforeAll(async () => {
    db = await createTestDb();
    p = await createPerson(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('débito com data passada e conta nasce paga; sem conta nasce pendente; overdue não é gravado', async () => {
    const [paid, pending, overdue] = await createTx(db, p, [
      item(),
      item({ account_id: null }),
      item({ account_id: null, status: 'overdue' }),
    ]);
    expect(paid).toMatchObject({ status: 'paid', amount: 5000, tag_ids: [] });
    expect(pending).toMatchObject({ status: 'pending', account_id: null });
    expect(overdue).toMatchObject({ status: 'pending' });
  });

  it('data futura nasce pendente e as tags são gravadas', async () => {
    const future = await dayFromToday(db, 10);
    const [tx] = await createTx(db, p, [item({ date: future, tag_ids: [p.tag] })]);
    expect(tx).toMatchObject({ status: 'pending', tag_ids: [p.tag] });
  });

  it('crédito parcelado: centavos que sobram na 1ª parcela e faturas consecutivas', async () => {
    // Fechamento dia 25: compra dia 24 entra na fatura do próprio mês; as demais, mês a mês.
    const parcels = await createTx(db, p, [credit({ amount: 1000, date: '2026-03-24', installments: 3 })]);
    expect(parcels.map((t) => t.amount)).toEqual([334, 333, 333]);
    expect(parcels.map((t) => t.invoice_month)).toEqual(['2026-03', '2026-04', '2026-05']);
    expect(parcels.map((t) => t.installment_n)).toEqual([1, 2, 3]);
    expect(new Set(parcels.map((t) => t.purchase_id)).size).toBe(1);
    expect(parcels[0]?.status).toBe('pending');
    expect(parcels[0]?.account_id).toBeNull();
  });

  it('compra no dia do fechamento cai na fatura do mês seguinte', async () => {
    const [tx] = await createTx(db, p, [credit({ date: '2026-03-25' })]);
    expect(tx?.invoice_month).toBe('2026-04');
  });

  it('dezembro vira janeiro na fatura', async () => {
    const [tx] = await createTx(db, p, [credit({ date: '2026-12-30' })]);
    expect(tx?.invoice_month).toBe('2027-01');
  });

  it('createMany é atômico: se um falha, nenhum é gravado', async () => {
    const before = await one<{ n: number }>(db, 'select count(*)::int n from public.transactions');
    const e = await run((q) =>
      sqlError(
        q.query('select public.create_transactions($1::jsonb)', [JSON.stringify([item(), item({ amount: 0 })])]),
      ),
    );
    expect(e).toMatchObject({ code: 'P0V01', hint: 'amount', message: 'O valor deve ser maior que zero.' });
    const after = await one<{ n: number }>(db, 'select count(*)::int n from public.transactions');
    expect(after.n).toBe(before.n);
  });

  const FAKE = '00000000-0000-4000-8000-000000000001';
  it.each<[string, () => Tx, string, string]>([
    ['crédito sem cartão', () => credit({ card_id: null }), 'cardId', 'Escolha o cartão.'],
    [
      'crédito com conta',
      () => credit({ account_id: p.account }),
      'accountId',
      'Compra no crédito não sai de uma conta; ela sai quando a fatura é paga.',
    ],
    ['receita no crédito', () => credit({ kind: 'income' }), 'paymentMethod', 'Receita não pode ser no crédito.'],
    ['cartão fora do crédito', () => item({ card_id: p.card }), 'cardId', 'Só compras no crédito usam cartão.'],
    ['parcelado no débito', () => item({ installments: 3 }), 'installments', 'Parcelamento só vale para o crédito.'],
    ['pago sem conta', () => item({ status: 'paid', account_id: null }), 'accountId', 'Informe a conta.'],
    [
      'parcela de menos de 1 centavo',
      () => credit({ amount: 2, installments: 3 }),
      'amount',
      'O valor é pequeno demais: cada parcela precisa ter ao menos R$ 0,01.',
    ],
    ['49 parcelas', () => credit({ installments: 49 }), 'installments', 'Máximo de 48 parcelas.'],
    ['descrição vazia', () => item({ description: '  ' }), 'description', 'Informe a descrição.'],
    ['data impossível', () => item({ date: '2026-02-30' }), 'date', 'Data inválida (use AAAA-MM-DD).'],
    ['categoria inexistente', () => item({ category_id: FAKE }), 'categoryId', 'Categoria não encontrada.'],
    [
      'categoria de despesa em receita',
      () => item({ kind: 'income' }),
      'categoryId',
      'Escolha uma categoria de receita.',
    ],
    ['tag inexistente', () => item({ tag_ids: [FAKE] }), 'tagIds', 'Tag não encontrada.'],
  ])('rejeita com a mensagem do mock: %s', async (_name, make, hint, message) => {
    const e = await run((q) =>
      sqlError(q.query('select public.create_transactions($1::jsonb)', [JSON.stringify([make()])])),
    );
    expect(e).toMatchObject({ code: 'P0V01', hint, message });
  });

  it('não aceita compra em fatura já paga', async () => {
    const [tx] = await createTx(db, p, [credit({ date: '2025-06-10', amount: 7000 })]);
    expect(tx?.invoice_month).toBe('2025-06');
    await call(db, p.id, 'select public.pay_invoice($1, $2, $3)', [p.card, '2025-06', p.account]);
    const e = await run((q) =>
      sqlError(
        q.query('select public.create_transactions($1::jsonb)', [JSON.stringify([credit({ date: '2025-06-10' })])]),
      ),
    );
    expect(e).toMatchObject({
      code: 'P0C01',
      message: 'A fatura de 2025-06 deste cartão já foi paga. Use uma data posterior ao fechamento.',
    });
    // E a compra que já estava lá não pode ser removida nem editada, nem pela API direta.
    const remove = await run((q) => sqlError(q.query('select public.remove_transaction($1)', [tx?.id])));
    expect(remove.message).toBe('Há compras em uma fatura já paga; elas não podem ser removidas.');
    const patch = await run((q) =>
      sqlError(
        q.query('select public.update_transaction($1, $2::jsonb)', [tx?.id, JSON.stringify({ description: 'x' })]),
      ),
    );
    expect(patch.message).toBe('Esta compra está em uma fatura já paga e não pode ser alterada.');
    const direct = await run((q) => sqlError(q.query('delete from public.transactions where id = $1', [tx?.id])));
    expect(direct.code).toBe('P0C01');
  });

  it('remove_transaction com wholePurchase apaga todas as parcelas (e as tags)', async () => {
    const parcels = await createTx(db, p, [
      credit({ date: '2026-07-10', amount: 3000, installments: 3, tag_ids: [p.tag] }),
    ]);
    const first = parcels[0] as Tx;
    await call(db, p.id, 'select public.remove_transaction($1, false)', [first.id]);
    const left = await run((q) =>
      rows(q, 'select id from public.transactions where purchase_id = $1', [first.purchase_id]),
    );
    expect(left).toHaveLength(2);
    await call(db, p.id, 'select public.remove_transaction($1, true)', [(parcels[1] as Tx).id]);
    expect(
      await run((q) => rows(q, 'select id from public.transactions where purchase_id = $1', [first.purchase_id])),
    ).toHaveLength(0);
    expect(
      await run((q) => rows(q, 'select 1 from public.transaction_tags where transaction_id = $1', [first.id])),
    ).toHaveLength(0);
  });

  it('remove de um lançamento que não existe', async () => {
    const e = await run((q) =>
      sqlError(q.query('select public.remove_transaction($1)', ['00000000-0000-4000-8000-000000000001'])),
    );
    expect(e).toMatchObject({ code: 'P0N01', hint: 'Lançamento', message: 'Lançamento não encontrado(a).' });
  });

  it('update_transaction: descrição e categoria valem para a compra inteira; data move todas as faturas', async () => {
    const parcels = await createTx(db, p, [
      credit({ date: '2026-08-10', amount: 3000, installments: 3, description: 'Fogão' }),
    ]);
    const second = parcels[1] as Tx;
    await call(db, p.id, 'select public.update_transaction($1, $2::jsonb)', [
      second.id,
      JSON.stringify({ description: 'Fogão novo', tag_ids: [p.tag] }),
    ]);
    const all = await run((q) =>
      rows<Tx>(q, 'select description from public.transactions where purchase_id = $1', [second.purchase_id]),
    );
    expect(all.map((t) => t.description)).toEqual(['Fogão novo', 'Fogão novo', 'Fogão novo']);
    const moved = await call<Tx>(db, p.id, 'select public.update_transaction($1, $2::jsonb)', [
      second.id,
      JSON.stringify({ date: '2026-08-26' }),
    ]);
    expect(moved.invoice_month).toBe('2026-10'); // 2ª parcela: base 2026-09 (dia 26 >= 25) + 1
    const months = await run((q) =>
      rows<Tx>(q, 'select invoice_month from public.transactions where purchase_id = $1 order by installment_n', [
        second.purchase_id,
      ]),
    );
    expect(months.map((m) => m.invoice_month)).toEqual(['2026-09', '2026-10', '2026-11']);
  });

  it('update_transaction recusa trocar crédito por débito e status em crédito', async () => {
    const [c] = await createTx(db, p, [credit({ date: '2026-09-10' })]);
    const swap = await run((q) =>
      sqlError(
        q.query('select public.update_transaction($1, $2::jsonb)', [c?.id, JSON.stringify({ payment_method: 'pix' })]),
      ),
    );
    expect(swap.message).toBe(
      'Para trocar entre crédito e outras formas de pagamento, exclua o lançamento e lance de novo.',
    );
    const status = await run((q) =>
      sqlError(q.query('select public.update_transaction($1, $2::jsonb)', [c?.id, JSON.stringify({ status: 'paid' })])),
    );
    expect(status.message).toBe('O status de compras no crédito depende do pagamento da fatura.');
  });

  it('mark_transaction_paid / pending e a conta arquivada', async () => {
    const [tx] = await createTx(db, p, [item({ account_id: null, date: '2026-02-01' })]);
    const e = await run((q) => sqlError(q.query('select public.mark_transaction_paid($1)', [tx?.id])));
    expect(e).toMatchObject({ code: 'P0V01', hint: 'accountId', message: 'Informe a conta.' });
    const paid = await call<Tx>(db, p.id, 'select public.mark_transaction_paid($1, $2)', [tx?.id, p.account]);
    expect(paid).toMatchObject({ status: 'paid', account_id: p.account });
    const back = await call<Tx>(db, p.id, 'select public.mark_transaction_pending($1)', [tx?.id]);
    expect(back.status).toBe('pending');
    await run((q) => q.query('update public.accounts set archived = true where id = $1', [p.account2]));
    const arch = await run((q) =>
      sqlError(q.query('select public.mark_transaction_paid($1, $2)', [tx?.id, p.account2])),
    );
    expect(arch.message).toBe('Escolha uma conta que não esteja arquivada.');
    const [cc] = await createTx(db, p, [credit()]);
    const credErr = await run((q) =>
      sqlError(q.query('select public.mark_transaction_paid($1, $2)', [cc?.id, p.account])),
    );
    expect(credErr.message).toBe('Compras no crédito são pagas junto com a fatura do cartão.');
  });
});
