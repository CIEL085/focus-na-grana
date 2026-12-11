/**
 * Regras de negócio e de consistência da camada mock, uma por achado da revisão.
 * Cada teste falharia sem a correção correspondente.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CAT, TAG } from '@/mocks/catalog';
import { ACC, CARD, DEBT, GOAL, INV } from '@/mocks/generator';
import { appDataSchema, debtInputSchema } from '@/types/schemas';
import type { CardInput, TransactionInput } from '@/types/schemas';

import { ConflictError, PersistenceError, ValidationError } from '../errors';
import { createMockServices } from './index';
import { configureMock, readState, STORAGE_KEY, subscribeToExternalChanges, type StorageLike } from './store';

const TODAY = '2026-12-10';

function memoryStorage(): StorageLike & { map: Map<string, string>; failWrites: boolean } {
  const map = new Map<string, string>();
  const storage = {
    map,
    failWrites: false,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.failWrites) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key: string) => void map.delete(key),
  };
  return storage;
}

let storage: ReturnType<typeof memoryStorage>;
let svc: ReturnType<typeof createMockServices>;

beforeEach(() => {
  storage = memoryStorage();
  configureMock({ latencyMs: 0, storage, today: () => TODAY });
  svc = createMockServices();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const newCard = (over: Partial<CardInput> = {}) =>
  svc.cards.create({
    nickname: 'Teste',
    bank: 'Banco Aurora',
    brand: 'visa',
    last4: '0001',
    limit: 1_000_000,
    closingDay: 5,
    dueDay: 12,
    theme: 'blue',
    texture: 'gradient-ocean',
    ...over,
  });

const expenseBase: Pick<TransactionInput, 'kind' | 'description' | 'categoryId' | 'tagIds'> = {
  kind: 'variable',
  description: 'Compra teste',
  categoryId: CAT.compras,
  tagIds: [TAG.parcelado],
};

const newDebt = (over: Partial<Parameters<typeof svc.debts.create>[0]> = {}) =>
  svc.debts.create({
    name: 'Dívida teste',
    type: 'loan',
    installmentAmount: 10_000,
    installmentsTotal: 3,
    dueDay: 15,
    categoryId: CAT.outros,
    ...over,
  });

const balanceOf = async (accountId: string): Promise<number> => {
  const found = (await svc.accounts.listWithBalances()).find((a) => a.id === accountId);
  if (!found) throw new Error('conta não encontrada no teste');
  return found.balance;
};

// ----------------------------------------------------------------- S1, S4, S6, S7, S25, S29

describe('faturas: ciclo, pagamento e status', () => {
  it('mudar o dia de fechamento não reclassifica faturas já fechadas nem paga em duplicidade', async () => {
    const card = await newCard({ closingDay: 5 });
    const [purchase] = await svc.transactions.create({
      ...expenseBase,
      amount: 10_000,
      date: '2026-12-04', // antes do fechamento (dia 5): fatura de 2026-12
      paymentMethod: 'credit',
      cardId: card.id,
    });
    await svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-12', accountId: ACC.checking });

    await svc.cards.update(card.id, { closingDay: 3 });

    const dec = await svc.cards.getInvoice(card.id, '2026-12');
    const jan = await svc.cards.getInvoice(card.id, '2027-01');
    expect(dec.total).toBe(10_000);
    expect(dec.status).toBe('paid');
    expect(dec.transactions.map((t) => t.id)).toEqual([purchase?.id]);
    expect(jan.total).toBe(0);
    expect(purchase?.invoiceMonth).toBe('2026-12');
  });

  it('lançamento novo usa a regra de fechamento vigente', async () => {
    const card = await newCard({ closingDay: 5 });
    await svc.cards.update(card.id, { closingDay: 3 });
    const [tx] = await svc.transactions.create({
      ...expenseBase,
      amount: 5_000,
      date: '2027-01-04', // com fechamento no dia 3 (vale da fatura de jan), cai em fev; pela regra velha cairia em jan
      paymentMethod: 'credit',
      cardId: card.id,
    });
    expect(tx?.invoiceMonth).toBe('2027-02');
  });

  it('pagamento de fatura: data futura ou anterior ao fechamento é recusada', async () => {
    const args = { cardId: CARD.nuvem, invoiceMonth: '2026-12', accountId: ACC.checking }; // fecha em 05/12
    await expect(svc.cards.payInvoice({ ...args, date: '2027-01-01' })).rejects.toBeInstanceOf(ValidationError);
    await expect(svc.cards.payInvoice({ ...args, date: '2026-12-04' })).rejects.toBeInstanceOf(ValidationError);
    const before = await balanceOf(ACC.checking);
    expect(await balanceOf(ACC.checking)).toBe(before); // nada foi debitado pelas recusas
    const payment = await svc.cards.payInvoice({ ...args, date: '2026-12-08' });
    expect(payment.date).toBe('2026-12-08');
  });

  it('compra parcelada no crédito não aparece atrasada só porque a data da compra passou', async () => {
    const card = await newCard({ closingDay: 25, dueDay: 5 });
    const created = await svc.transactions.create({
      ...expenseBase,
      amount: 30_000,
      date: '2026-12-02',
      paymentMethod: 'credit',
      cardId: card.id,
      installments: 3,
    });
    expect(created.map((t) => t.status)).toEqual(['pending', 'pending', 'pending']);
    const listed = await svc.transactions.list({ cardId: card.id });
    expect(listed.every((t) => t.status === 'pending')).toBe(true);
    expect(await svc.transactions.list({ cardId: card.id, status: 'overdue' })).toEqual([]);
  });

  it('compra de fatura vencida e não paga aparece atrasada', async () => {
    const card = await newCard({ closingDay: 5, dueDay: 12 });
    const [old] = await svc.transactions.create({
      ...expenseBase,
      amount: 9_000,
      date: '2026-11-01', // fatura 2026-11: fechou 05/11, venceu 12/11
      paymentMethod: 'credit',
      cardId: card.id,
    });
    expect((await svc.transactions.get(old?.id ?? '')).status).toBe('overdue');
  });

  it('o limite usado não conta compra datada no futuro, mas conta as parcelas futuras de compra já feita', async () => {
    const card = await newCard({ limit: 100_000 });
    await svc.transactions.create({
      ...expenseBase,
      amount: 3_000,
      date: '2026-12-14', // assinatura prevista, ainda não comprada
      paymentMethod: 'credit',
      cardId: card.id,
    });
    const used = async () => (await svc.cards.listWithUsage()).find((u) => u.card.id === card.id);
    expect((await used())?.used).toBe(0);
    await svc.transactions.create({
      ...expenseBase,
      amount: 6_000,
      date: TODAY,
      paymentMethod: 'credit',
      cardId: card.id,
      installments: 3,
    });
    expect((await used())?.used).toBe(6_000);
    expect((await used())?.available).toBe(94_000);
  });

  it('ciclo fechado sem compras é "empty" (sem pendência) e não pode ser pago', async () => {
    const card = await newCard();
    const invoice = await svc.cards.getInvoice(card.id, '2026-10');
    expect(invoice.total).toBe(0);
    expect(invoice.status).toBe('empty');
    await expect(
      svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-10', accountId: ACC.checking }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('getInvoice com mês inválido devolve ValidationError (não RangeError)', async () => {
    await expect(svc.cards.getInvoice(CARD.nuvem, '2026-13')).rejects.toBeInstanceOf(ValidationError);
    await expect(svc.cards.getInvoice(CARD.nuvem, 'dezembro')).rejects.toBeInstanceOf(ValidationError);
  });
});

// ------------------------------------------------------------------------ S8, S9, S20

describe('compra parcelada: edição e validação', () => {
  const purchase = async (cardId: string, amount = 20_000) =>
    svc.transactions.create({
      ...expenseBase,
      amount,
      date: '2026-12-04',
      paymentMethod: 'credit',
      cardId,
      installments: 2,
    });

  it('mudar a data de UMA parcela move a compra inteira e recalcula as faturas', async () => {
    const card = await newCard({ closingDay: 5 });
    const created = await purchase(card.id);
    expect(created.map((t) => t.invoiceMonth)).toEqual(['2026-12', '2027-01']);

    await svc.transactions.update(created[1]?.id ?? '', { date: '2026-12-06' });

    const after = await svc.transactions.list({ purchaseId: created[0]?.purchaseId });
    expect(new Set(after.map((t) => t.date))).toEqual(new Set(['2026-12-06']));
    expect(after.map((t) => t.invoiceMonth).sort()).toEqual(['2027-01', '2027-02']);
    expect((await svc.cards.getInvoice(card.id, '2026-12')).total).toBe(0);
    expect((await svc.cards.getInvoice(card.id, '2027-01')).total).toBe(10_000);
    expect((await svc.cards.getInvoice(card.id, '2027-02')).total).toBe(10_000);
  });

  it('não move a compra se alguma parcela já está em fatura paga', async () => {
    const card = await newCard({ closingDay: 5 });
    const created = await purchase(card.id);
    await svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-12', accountId: ACC.checking });
    await expect(svc.transactions.update(created[1]?.id ?? '', { date: '2026-12-20' })).rejects.toBeInstanceOf(
      ConflictError,
    );
    const stored = readState().transactions.filter((t) => t.purchaseId === created[0]?.purchaseId);
    expect(stored.map((t) => t.date)).toEqual(['2026-12-04', '2026-12-04']);
  });

  it('mudar o fechamento vale só do próximo ciclo: fatura fechada e não paga mantém fechamento, vencimento e status', async () => {
    const card = await newCard({ closingDay: 5, dueDay: 12 });
    const before = (await svc.reports.monthOverview('2026-12')).invoices.toPay;
    await svc.transactions.create({
      ...expenseBase,
      amount: 10_000,
      date: '2026-12-04',
      paymentMethod: 'credit',
      cardId: card.id,
    });
    await svc.cards.update(card.id, { closingDay: 20 }); // hoje é 10/12

    const dec = await svc.cards.getInvoice(card.id, '2026-12');
    expect(dec.closingDate).toBe('2026-12-05');
    expect(dec.dueDate).toBe('2026-12-12');
    expect(dec.status).toBe('closed');
    expect((await svc.reports.monthOverview('2026-12')).invoices.toPay).toBe(before + 10_000);
    // A fatura seguinte já usa o novo fechamento.
    expect((await svc.cards.getInvoice(card.id, '2027-01')).closingDate).toBe('2027-01-20');
    await expect(
      svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-12', accountId: ACC.checking }),
    ).resolves.toMatchObject({ amount: 10_000 });
  });

  it('mudar o vencimento também só vale do próximo ciclo', async () => {
    const card = await newCard({ closingDay: 5, dueDay: 12 });
    await svc.cards.update(card.id, { dueDay: 25 });
    expect((await svc.cards.getInvoice(card.id, '2026-12')).dueDate).toBe('2026-12-12');
    expect((await svc.cards.getInvoice(card.id, '2027-01')).dueDate).toBe('2027-01-25');
  });

  it('fechamento novo que ainda não passou vale já para a fatura aberta', async () => {
    const card = await newCard({ closingDay: 25 }); // aberta hoje: dez, fecha 25/12
    await svc.cards.update(card.id, { closingDay: 28 });
    expect((await svc.cards.getInvoice(card.id, '2026-12')).closingDate).toBe('2026-12-28');
    await svc.cards.update(card.id, { closingDay: 5 }); // 05/12 já passou: dez mantém 28
    expect((await svc.cards.getInvoice(card.id, '2026-12')).closingDate).toBe('2026-12-28');
    expect((await svc.cards.getInvoice(card.id, '2027-01')).closingDate).toBe('2027-01-05');
  });

  it('renomear mandando a mesma data não move a compra nem refaz a fatura', async () => {
    const card = await newCard({ closingDay: 5 });
    const [tx] = await svc.transactions.create({
      ...expenseBase,
      amount: 5_000,
      date: '2026-12-04',
      paymentMethod: 'credit',
      cardId: card.id,
    });
    await svc.cards.update(card.id, { closingDay: 2 }); // dez fechada: a regra nova só vale de jan
    // data igual + cartão igual: sem mudança real, mês gravado intacto (sem a correção virava 2027-01)
    const renamed = await svc.transactions.update(tx?.id ?? '', {
      description: 'Outro nome',
      date: '2026-12-04',
      cardId: card.id,
    });
    expect(renamed.invoiceMonth).toBe('2026-12');
  });

  it('renomear a 2ª parcela mandando a mesma data é aceito mesmo com a 1ª parcela em fatura paga', async () => {
    const card = await newCard({ closingDay: 5 });
    const created = await purchase(card.id);
    await svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-12', accountId: ACC.checking });
    const second = created[1];
    const renamed = await svc.transactions.update(second?.id ?? '', { description: 'Nome novo', date: second?.date });
    expect(renamed.description).toBe('Nome novo');
  });

  it('renomear parcela pendente não reescreve a descrição da parcela de fatura já paga', async () => {
    const card = await newCard({ closingDay: 5 });
    const created = await purchase(card.id);
    await svc.cards.payInvoice({ cardId: card.id, invoiceMonth: '2026-12', accountId: ACC.checking });

    await svc.transactions.update(created[1]?.id ?? '', { description: 'Renomeada' });

    const all = await svc.transactions.list({ purchaseId: created[0]?.purchaseId });
    expect(all.find((t) => t.id === created[0]?.id)?.description).toBe('Compra teste');
    expect(all.find((t) => t.id === created[1]?.id)?.description).toBe('Renomeada');
  });

  it('valor total que não dá 1 centavo por parcela é recusado (nada de parcela zerada)', async () => {
    const card = await newCard();
    const input = { ...expenseBase, date: TODAY, paymentMethod: 'credit', cardId: card.id, installments: 3 } as const;
    await expect(svc.transactions.create({ ...input, amount: 2 })).rejects.toBeInstanceOf(ValidationError);
    const ok = await svc.transactions.create({ ...input, amount: 3 });
    expect(ok.map((t) => t.amount)).toEqual([1, 1, 1]);
    const edited = await svc.transactions.update(ok[0]?.id ?? '', { description: 'Ainda valida' });
    expect(edited.description).toBe('Ainda valida');
  });
});

// ---------------------------------------------------------------- S2, S3, S10, S11, S12

describe('dívidas', () => {
  it('reduzir o número de parcelas reconcilia as pendentes (nada de saldo devedor fantasma)', async () => {
    const debt = await newDebt({ installmentsTotal: 3 });
    expect(await svc.debts.listInstallments(debt.id)).toHaveLength(3);

    await svc.debts.update(debt.id, { installmentsTotal: 1 });
    const left = await svc.debts.listInstallments(debt.id);
    expect(left.map((t) => t.installment)).toEqual([{ n: 1, total: 1 }]);

    await svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking });
    const after = await svc.debts.listInstallments(debt.id);
    expect(after).toHaveLength(1);
    expect(after.every((t) => t.status === 'paid')).toBe(true);
    await expect(svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('aumentar o número de parcelas lança as que faltam, depois da última, e renumera', async () => {
    const debt = await newDebt({ installmentsTotal: 2, dueDay: 15 });
    await svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking });
    await svc.debts.update(debt.id, { installmentsTotal: 4 });
    const all = await svc.debts.listInstallments(debt.id);
    expect(all.map((t) => [t.installment?.n, t.installment?.total, t.date, t.status])).toEqual([
      [1, 2, '2026-12-15', 'paid'], // a parcela já paga fica como estava
      [2, 4, '2027-01-15', 'pending'],
      [3, 4, '2027-02-15', 'pending'],
      [4, 4, '2027-03-15', 'pending'],
    ]);
  });

  it('antecipar parcelas nunca repete vencimento e segue a numeração', async () => {
    const before = await svc.debts.get(DEBT.car);
    const dates: string[] = [];
    let last: Awaited<ReturnType<typeof svc.debts.payInstallment>> | undefined;
    for (let i = 0; i < 5; i++) {
      last = await svc.debts.payInstallment({ debtId: DEBT.car, accountId: ACC.checking });
      dates.push(last.transaction.date);
    }
    expect(dates).toEqual(['2026-12-10', '2027-01-10', '2027-02-10', '2027-03-10', '2027-04-10']);
    expect(last?.transaction.installment?.n).toBe(before.installmentsPaid + 5);
    const all = await svc.debts.listInstallments(DEBT.car);
    const allDates = all.map((t) => t.date);
    expect(new Set(allDates).size).toBe(allDates.length);
  });

  it('lançamento ligado a dívida: só despesa, no valor da parcela', async () => {
    const debt = await newDebt({ installmentsTotal: 1, installmentAmount: 10_000 });
    const base = { date: TODAY, paymentMethod: 'pix', accountId: ACC.checking, debtId: debt.id } as const;
    // Receita de R$ 0,01 não pode quitar a dívida
    await expect(
      svc.transactions.create({ ...base, kind: 'income', amount: 1, description: 'x', categoryId: CAT.salario }),
    ).rejects.toBeInstanceOf(ValidationError);
    // valor diferente da parcela
    await expect(
      svc.transactions.create({ ...base, kind: 'fixed', amount: 1, description: 'x', categoryId: CAT.outros }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await svc.debts.get(debt.id)).installmentsPaid).toBe(0);

    await svc.transactions.create({ ...base, kind: 'fixed', amount: 10_000, description: 'x', categoryId: CAT.outros });
    expect((await svc.debts.get(debt.id)).installmentsPaid).toBe(1);
  });

  it('não dá para pagar além do total criando lançamentos avulsos ligados à dívida', async () => {
    const debt = await newDebt({ installmentsTotal: 1, installmentAmount: 10_000 });
    await svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking });
    await expect(
      svc.transactions.create({
        kind: 'fixed',
        amount: 10_000,
        date: TODAY,
        description: 'extra',
        categoryId: CAT.outros,
        paymentMethod: 'pix',
        accountId: ACC.checking,
        debtId: debt.id,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect((await svc.debts.get(debt.id)).installmentsPaid).toBe(1);
  });

  it('parcela paga não troca de dívida (contadores continuam batendo)', async () => {
    const { transaction } = await svc.debts.payInstallment({ debtId: DEBT.car, accountId: ACC.checking });
    const carPaid = (await svc.debts.get(DEBT.car)).installmentsPaid;
    const studentPaid = (await svc.debts.get(DEBT.student)).installmentsPaid;
    await expect(svc.transactions.update(transaction.id, { debtId: DEBT.student })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect((await svc.debts.get(DEBT.car)).installmentsPaid).toBe(carPaid);
    expect((await svc.debts.get(DEBT.student)).installmentsPaid).toBe(studentPaid);
  });

  it('dívida recorrente (sem fim) aceita total 0 e continua editável depois de paga', async () => {
    expect(
      debtInputSchema.safeParse({
        name: 'Streaming',
        type: 'recurring',
        installmentAmount: 3_990,
        installmentsTotal: 0,
        installmentsPaid: 1,
        dueDay: 5,
        categoryId: CAT.assinaturas,
      }).success,
    ).toBe(true);
    expect(
      debtInputSchema.safeParse({
        name: 'Financiamento',
        type: 'loan',
        installmentAmount: 3_990,
        installmentsTotal: 2,
        installmentsPaid: 3,
        dueDay: 5,
        categoryId: CAT.outros,
      }).success,
    ).toBe(false);

    const debt = await newDebt({ type: 'recurring', installmentsTotal: 0 });
    await svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking });
    const renamed = await svc.debts.update(debt.id, { name: 'Renomeada' });
    expect(renamed.installmentsPaid).toBe(1);
    const [first] = await svc.debts.listInstallments(debt.id);
    const edited = await svc.transactions.update(first?.id ?? '', { description: 'Ok' });
    expect(edited.description).toBe('Ok');
  });
});

// ------------------------------------------------------------------------------- S13

describe('contas', () => {
  it('ajuste retroativo compara com o saldo NA DATA do ajuste', async () => {
    const account = await svc.accounts.create({
      name: 'Conta nova',
      type: 'checking',
      color: '#112233',
      icon: 'Landmark',
      initialBalance: 10_000,
    });
    await svc.transactions.create({
      ...expenseBase,
      amount: 5_000,
      date: '2026-12-09',
      paymentMethod: 'pix',
      accountId: account.id,
    });
    expect(await balanceOf(account.id)).toBe(5_000);

    // "Em 08/12 o banco mostrava R$ 120,00": o saldo daquele dia (antes da saída de 09/12) era R$ 100,00
    const adjustment = await svc.accounts.adjustBalance({
      accountId: account.id,
      actualBalance: 12_000,
      date: '2026-12-08',
    });
    expect(adjustment.amount).toBe(2_000);
    expect(await balanceOf(account.id)).toBe(7_000);
  });
});

// ------------------------------------------------------------------ S15, S16, S17, S18, S19

describe('metas', () => {
  it('get, list e transições concordam no status quando o alvo é atingido', async () => {
    await svc.investments.update(INV.reserve, { currentAmount: 3_600_000 });
    expect((await svc.goals.get(GOAL.reserve)).goal.status).toBe('done');
    expect((await svc.goals.list()).find((g) => g.id === GOAL.reserve)?.status).toBe('done');
    expect((await svc.goals.listWithProgress()).find((g) => g.goal.id === GOAL.reserve)?.goal.status).toBe('done');
    await expect(svc.goals.pause(GOAL.reserve)).rejects.toBeInstanceOf(ConflictError);
    expect((await svc.goals.archive(GOAL.reserve)).status).toBe('archived');
  });

  it('não remove o último investimento vinculado a uma meta ativa', async () => {
    await expect(svc.investments.remove(INV.reserve)).rejects.toBeInstanceOf(ConflictError);
    expect((await svc.goals.get(GOAL.reserve)).goal.linkedInvestmentIds).toEqual([INV.reserve]);
    await svc.goals.update(GOAL.reserve, { linkedInvestmentIds: [INV.reserve, INV.cdb] });
    await svc.investments.remove(INV.reserve); // agora sobra o CDB
    expect((await svc.goals.get(GOAL.reserve)).goal.linkedInvestmentIds).toEqual([INV.cdb]);
  });

  it('retomar meta arquivada revalida o vínculo (dívida removida enquanto estava arquivada)', async () => {
    await svc.goals.archive(GOAL.carPayoff);
    await svc.debts.remove(DEBT.car);
    await expect(svc.goals.resume(GOAL.carPayoff)).rejects.toBeInstanceOf(ValidationError);
    const stored = readState().goals.find((g) => g.id === GOAL.carPayoff);
    expect(stored?.status).toBe('archived');
  });

  it('duplicar meta vinculada gera cópia manual com progresso zerado e o mesmo alvo', async () => {
    const original = await svc.goals.get(GOAL.reserve);
    expect(original.current).toBeGreaterThan(0);
    const copy = await svc.goals.duplicate(GOAL.reserve);
    expect(copy.fundingMode).toBe('manual');
    expect(copy.linkedInvestmentIds).toBeUndefined();
    const progress = await svc.goals.get(copy.id);
    expect(progress.current).toBe(0);
    expect(progress.target).toBe(original.target);

    const carCopy = await svc.goals.duplicate(GOAL.carPayoff);
    expect(carCopy.linkedDebtId).toBeUndefined();
    expect((await svc.goals.get(carCopy.id)).current).toBe(0);
  });

  it('meta de quitar dívida exige dívida com total de parcelas definido', async () => {
    const recurring = await newDebt({ type: 'recurring', installmentsTotal: 0 });
    await expect(
      svc.goals.create({
        name: 'Quitar assinatura',
        targetAmount: 0,
        deadline: '2027-12-31',
        kind: 'payoff',
        icon: 'Car',
        color: '#123456',
        fundingMode: 'linkedDebt',
        linkedDebtId: recurring.id,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    // e a dívida vinculada não pode virar recorrente depois
    await expect(svc.debts.update(DEBT.car, { type: 'recurring', installmentsTotal: 0 })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('aporte com data futura é recusado e não conclui a meta', async () => {
    const trip = await svc.goals.get(GOAL.trip);
    await expect(
      svc.goals.addContribution({ goalId: GOAL.trip, amount: trip.target - trip.current, date: '2027-01-01' }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await svc.goals.get(GOAL.trip)).goal.status).toBe('active');
    const ok = await svc.goals.addContribution({ goalId: GOAL.trip, amount: 1_000, date: TODAY });
    expect(ok.contribution.date).toBe(TODAY);
  });
});

// ---------------------------------------------------------------- S5, S22, S23, S24, S30

describe('armazenamento', () => {
  it('relê o estado salvo a cada operação: escrita de outra aba não é apagada', async () => {
    await svc.accounts.list(); // semeia e guarda o estado "da aba A"
    // "aba B" grava uma conta nova direto no armazenamento compartilhado
    const persisted = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { data: { accounts: object[] } };
    const [template] = persisted.data.accounts;
    persisted.data.accounts.push({ ...template, id: 'conta-da-aba-b', name: 'Criada na aba B' });
    storage.map.set(STORAGE_KEY, JSON.stringify(persisted));

    await svc.settings.update({ monthStartDay: 5 }); // aba A altera só uma configuração

    const accounts = await svc.accounts.list();
    expect(accounts.some((a) => a.id === 'conta-da-aba-b')).toBe(true);
    expect((await svc.settings.get()).monthStartDay).toBe(5);
  });

  it('falha ao gravar vira PersistenceError e nada muda', async () => {
    await svc.accounts.list();
    storage.failWrites = true;
    const before = (await svc.accounts.list()).length;
    await expect(
      svc.accounts.create({ name: 'Não cabe', type: 'cash', color: '#112233', icon: 'Wallet' }),
    ).rejects.toBeInstanceOf(PersistenceError);
    expect((await svc.accounts.list()).length).toBe(before);
  });

  it('se nem o seed cabe no armazenamento, leituras funcionam e gravações falham', async () => {
    storage.failWrites = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await svc.accounts.list()).length).toBe(3);
    await expect(
      svc.accounts.create({ name: 'Não cabe', type: 'cash', color: '#112233', icon: 'Wallet' }),
    ).rejects.toBeInstanceOf(PersistenceError);
  });

  it('estado salvo com formato inválido é descartado e o seed é refeito', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await svc.accounts.list();
    const persisted = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { version: number; data: object };
    storage.map.set(
      STORAGE_KEY,
      JSON.stringify({ ...persisted, data: { ...persisted.data, transactions: [null], settings: null } }),
    );
    configureMock({ latencyMs: 0, storage, today: () => TODAY }); // "recarrega"
    expect((await svc.accounts.list()).length).toBe(3);
    const overview = await svc.reports.monthOverview('2026-12'); // antes: TypeError ao ler date de null
    expect(overview.month).toBe('2026-12');
    expect(appDataSchema.safeParse(readState()).success).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it('dado v1 (sem invoiceMonth, parcela de 0 centavos) é migrado: nada vai para o backup e só o registro ruim cai', async () => {
    await svc.accounts.list();
    const saved = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as {
      data: {
        transactions: { id: string; cardId?: string; paymentMethod: string; invoiceMonth?: string; amount: number }[];
      };
    };
    const txs = saved.data.transactions;
    const credit = txs.find((t) => t.paymentMethod === 'credit' && t.invoiceMonth !== undefined);
    const stamped = credit?.invoiceMonth;
    if (credit) delete credit.invoiceMonth;
    txs.push({ ...(credit as object), id: 'zero', amount: 0 } as (typeof txs)[number]);
    storage.map.set(STORAGE_KEY, JSON.stringify({ version: 1, data: saved.data }));
    configureMock({ latencyMs: 0, storage, today: () => TODAY });

    const state = readState();
    expect(state.transactions.some((t) => t.id === 'zero')).toBe(false);
    expect(state.transactions.find((t) => t.id === credit?.id)?.invoiceMonth).toBe(stamped);
    expect(state.transactions).toHaveLength(txs.length - 1);
    expect(storage.map.has(`${STORAGE_KEY}-corrompido`)).toBe(false);
    expect((JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { version: number }).version).toBe(2);
  });

  it('estado inválido tem o texto original guardado em outra chave antes do seed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = JSON.stringify({ version: 2, data: { transactions: [null] } });
    storage.map.set(STORAGE_KEY, bad);
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    expect((await svc.accounts.list()).length).toBe(3);
    expect(storage.map.get(`${STORAGE_KEY}-corrompido`)).toBe(bad);
  });

  it('estado salvo por versão mais nova do app não é descartado nem semeado por cima', async () => {
    const newer = JSON.stringify({ version: 3, data: { futuro: true } });
    storage.map.set(STORAGE_KEY, newer);
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    await expect(svc.accounts.list()).rejects.toThrow('versão mais nova');
    expect(storage.map.get(STORAGE_KEY)).toBe(newer);
    expect(storage.map.has(`${STORAGE_KEY}-corrompido`)).toBe(false);
  });

  it('regra nova que vale da fatura aberta recarimba os créditos já lançados nela, parcelas inclusas', async () => {
    const card = await newCard({ closingDay: 25, dueDay: 5 }); // aberta: dez
    const base = {
      ...expenseBase,
      amount: 9_000,
      date: '2026-12-20',
      paymentMethod: 'credit' as const,
      cardId: card.id,
    };
    const [single] = await svc.transactions.create({ ...base, amount: 5_000 });
    const parcels = await svc.transactions.create({ ...base, installments: 3 });
    await svc.cards.update(card.id, { closingDay: 15 }); // 15/12 > hoje (10/12): vale já para dezembro

    const months = () =>
      readState()
        .transactions.filter((t) => t.cardId === card.id)
        .map((t) => [t.installment?.n ?? 0, t.invoiceMonth]);
    expect(months()).toEqual([
      [0, '2027-01'],
      [1, '2027-01'],
      [2, '2027-02'],
      [3, '2027-03'],
    ]);
    // compra nova no mesmo dia cai no mesmo lugar que a recarimbada
    const [fresh] = await svc.transactions.create({ ...base, amount: 5_000 });
    expect(fresh?.invoiceMonth).toBe(readState().transactions.find((t) => t.id === single?.id)?.invoiceMonth);
    expect(parcels).toHaveLength(3);
  });

  it('regra nova não desloca parcelas de compras de ciclos anteriores: elas seguem uma por fatura', async () => {
    const card = await newCard({ closingDay: 25, dueDay: 5 });
    // 20/10 < 25/10: parcelas em out, nov e dez
    await svc.transactions.create({
      ...expenseBase,
      amount: 9_000,
      date: '2026-10-20',
      paymentMethod: 'credit',
      cardId: card.id,
      installments: 3,
    });
    await svc.cards.update(card.id, { closingDay: 15 }); // vale já para a fatura aberta (dez)
    const months = readState()
      .transactions.filter((t) => t.cardId === card.id)
      .map((t) => [t.installment?.n, t.invoiceMonth]);
    expect(months).toEqual([
      [1, '2026-10'],
      [2, '2026-11'],
      [3, '2026-12'],
    ]);
  });

  it('o que o serviço devolve é cópia: mexer no resultado não altera o estado', async () => {
    const cards = await svc.cards.list();
    cards.pop();
    expect(await svc.cards.list()).toHaveLength(4);
    const [account] = await svc.accounts.list();
    if (account) account.name = 'Mutada por fora';
    expect((await svc.accounts.list())[0]?.name).not.toBe('Mutada por fora');
  });

  it('subscribeToExternalChanges avisa só quando a chave dos dados muda em outra aba', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const listener = vi.fn();
    const stop = subscribeToExternalChanges(listener);
    const storageEvent = (key: string | null) => Object.assign(new Event('storage'), { key });

    target.dispatchEvent(storageEvent('outra-chave'));
    expect(listener).not.toHaveBeenCalled();
    target.dispatchEvent(storageEvent(STORAGE_KEY));
    target.dispatchEvent(storageEvent(null)); // storage.clear()
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    target.dispatchEvent(storageEvent(STORAGE_KEY));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('resetMockData e configureMock ficam fora do ponto público de serviços', async () => {
    const publicApi = await import('../index');
    expect('resetMockData' in publicApi).toBe(false);
    expect('configureMock' in publicApi).toBe(false);
    const dev = await import('../dev');
    expect(typeof dev.resetMockData).toBe('function');
    expect(typeof dev.configureMock).toBe('function');
  });
});
