import { beforeEach, describe, expect, it } from 'vitest';

import { ACC, CARD, DEBT, GOAL, INV } from '@/mocks/generator';
import { CAT, TAG } from '@/mocks/catalog';
import { accountBalance, walletTotal } from '@/lib/balances';

import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { createMockServices } from './index';
import { configureMock, readState, resetMockData, STORAGE_KEY, type StorageLike } from './store';
import type { TransactionInput } from '@/types/schemas';

const TODAY = '2026-12-10';

function memoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

let storage: ReturnType<typeof memoryStorage>;
let svc: ReturnType<typeof createMockServices>;

beforeEach(() => {
  storage = memoryStorage();
  configureMock({ latencyMs: 0, storage, today: () => TODAY });
  svc = createMockServices();
});

const balanceOf = async (accountId: string): Promise<number> => {
  const accounts = await svc.accounts.listWithBalances();
  const found = accounts.find((a) => a.id === accountId);
  if (!found) throw new Error('conta não encontrada no teste');
  return found.balance;
};

describe('persistência', () => {
  it('semeia na 1ª visita e grava em fng-data-v1', async () => {
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
    await svc.accounts.list();
    expect(storage.map.has(STORAGE_KEY)).toBe(true);
    expect(STORAGE_KEY).toBe('fng-data-v1');
  });

  it('o que foi gravado sobrevive a um recarregamento', async () => {
    await svc.tags.create({ name: 'novatag', color: '#112233' });
    configureMock({ latencyMs: 0, storage, today: () => TODAY }); // "recarrega": limpa a memória
    const tags = await createMockServices().tags.list();
    expect(tags.some((t) => t.name === 'novatag')).toBe(true);
  });

  it('dado corrompido no armazenamento é ignorado e reseedado', async () => {
    storage.map.set(STORAGE_KEY, '{ isso nao e json');
    expect((await svc.accounts.list()).length).toBe(3);
    storage.map.set(STORAGE_KEY, JSON.stringify({ version: 0, data: {} }));
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    expect((await svc.accounts.list()).length).toBe(3);
  });

  it('resetMockData volta ao estado inicial', async () => {
    await svc.tags.create({ name: 'temporaria', color: '#112233' });
    resetMockData();
    expect((await svc.tags.list()).some((t) => t.name === 'temporaria')).toBe(false);
  });
});

describe('contas', () => {
  it('ajuste de saldo registra a diferença com sinal e o saldo passa a bater', async () => {
    const before = await balanceOf(ACC.checking);
    const adjustment = await svc.accounts.adjustBalance({ accountId: ACC.checking, actualBalance: before - 12_345 });
    expect(adjustment.amount).toBe(-12_345);
    expect(await balanceOf(ACC.checking)).toBe(before - 12_345);

    const up = await svc.accounts.adjustBalance({ accountId: ACC.checking, actualBalance: before + 1_000 });
    expect(up.amount).toBe(1_000 + 12_345);
    expect(await balanceOf(ACC.checking)).toBe(before + 1_000);
  });

  it('ajuste para o mesmo saldo é recusado', async () => {
    const balance = await balanceOf(ACC.cash);
    await expect(svc.accounts.adjustBalance({ accountId: ACC.cash, actualBalance: balance })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('transferência move o dinheiro sem alterar a carteira', async () => {
    const [c0, s0] = [await balanceOf(ACC.checking), await balanceOf(ACC.savings)];
    const wallet0 = (await svc.accounts.getWallet()).total;
    await svc.accounts.transfer({ fromAccountId: ACC.checking, toAccountId: ACC.savings, amount: 50_000 });
    expect(await balanceOf(ACC.checking)).toBe(c0 - 50_000);
    expect(await balanceOf(ACC.savings)).toBe(s0 + 50_000);
    expect((await svc.accounts.getWallet()).total).toBe(wallet0);
  });

  it('transferência para a mesma conta é inválida', async () => {
    await expect(
      svc.accounts.transfer({ fromAccountId: ACC.cash, toAccountId: ACC.cash, amount: 100 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('arquivar tira da carteira e das listas (sem excluir)', async () => {
    const wallet0 = (await svc.accounts.getWallet()).total;
    const savings = await balanceOf(ACC.savings);
    await svc.accounts.archive(ACC.savings);
    expect((await svc.accounts.list()).some((a) => a.id === ACC.savings)).toBe(false);
    expect((await svc.accounts.list({ includeArchived: true })).some((a) => a.id === ACC.savings)).toBe(true);
    expect((await svc.accounts.getWallet()).total).toBe(wallet0 - savings);
    await svc.accounts.unarchive(ACC.savings);
    expect((await svc.accounts.getWallet()).total).toBe(wallet0);
  });

  it('conta inexistente lança NotFoundError', async () => {
    await expect(svc.accounts.get('nao-existe')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('cria conta com padrões e valida cor', async () => {
    const account = await svc.accounts.create({
      name: 'Vale refeição',
      type: 'benefit',
      color: '#AABBCC',
      icon: 'Wallet',
    });
    expect(account).toMatchObject({ initialBalance: 0, includeInWallet: true, archived: false, institution: '' });
    await expect(
      svc.accounts.create({ name: 'x', type: 'cash', color: 'vermelho', icon: 'Wallet' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('cartões e faturas', () => {
  it('getInvoice: total = soma das parcelas do ciclo e datas seguem a regra', async () => {
    const invoice = await svc.cards.getInvoice(CARD.nuvem, '2026-12');
    expect(invoice.closingDate).toBe('2026-12-05');
    expect(invoice.dueDate).toBe('2026-12-12');
    expect(invoice.status).toBe('closed');
    expect(invoice.total).toBe(invoice.transactions.reduce((s, t) => s + t.amount, 0));
    expect(invoice.total).toBeGreaterThan(0);

    const aurora = await svc.cards.getInvoice(CARD.aurora, '2026-12');
    expect(aurora.status).toBe('open'); // fecha dia 25
    expect(aurora.dueDate).toBe('2027-01-05');
  });

  it('pagar fatura tira da conta, marca as compras como pagas e não paga duas vezes', async () => {
    const invoice = await svc.cards.getInvoice(CARD.nuvem, '2026-12');
    const before = await balanceOf(ACC.checking);
    const payment = await svc.cards.payInvoice({
      cardId: CARD.nuvem,
      invoiceMonth: '2026-12',
      accountId: ACC.checking,
    });
    expect(payment.amount).toBe(invoice.total);
    expect(await balanceOf(ACC.checking)).toBe(before - invoice.total);

    const after = await svc.cards.getInvoice(CARD.nuvem, '2026-12');
    expect(after.status).toBe('paid');
    expect(after.transactions.every((t) => t.status === 'paid')).toBe(true);
    await expect(
      svc.cards.payInvoice({ cardId: CARD.nuvem, invoiceMonth: '2026-12', accountId: ACC.checking }),
    ).rejects.toBeInstanceOf(ConflictError);

    const overview = await svc.reports.monthOverview('2026-12');
    expect(overview.invoices.paid).toBeGreaterThanOrEqual(invoice.total);
  });

  it('fatura ainda aberta não pode ser paga', async () => {
    await expect(
      svc.cards.payInvoice({ cardId: CARD.aurora, invoiceMonth: '2026-12', accountId: ACC.checking }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('uso do limite inclui parcelas futuras e nunca passa do que foi lançado', async () => {
    const usage = await svc.cards.listWithUsage();
    expect(usage).toHaveLength(4);
    for (const u of usage) {
      expect(u.available).toBe(u.card.limit - u.used);
      expect(u.used).toBeGreaterThan(0);
    }
  });

  it('cartão com lançamentos não pode ser removido; recém-criado pode', async () => {
    await expect(svc.cards.remove(CARD.nuvem)).rejects.toBeInstanceOf(ConflictError);
    const card = await svc.cards.create({
      nickname: 'Novo',
      bank: 'Banco Aurora',
      brand: 'visa',
      last4: '0001',
      limit: 100_000,
      closingDay: 10,
      dueDay: 17,
      theme: 'blue',
      texture: 'gradient-ocean',
    });
    await svc.cards.remove(card.id);
    await expect(svc.cards.get(card.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('só aceita 4 dígitos (nunca o número completo)', async () => {
    await expect(
      svc.cards.create({
        nickname: 'X',
        bank: 'Y',
        brand: 'visa',
        last4: '41111',
        limit: 1000,
        closingDay: 1,
        dueDay: 8,
        theme: 'black',
        texture: 'black',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('lançamentos', () => {
  const base: Pick<TransactionInput, 'kind' | 'description' | 'categoryId' | 'tagIds'> = {
    kind: 'variable',
    description: 'Compra teste',
    categoryId: CAT.compras,
    tagIds: [TAG.parcelado],
  };

  it('compra parcelada no crédito vira uma transação por parcela com a sobra na 1ª', async () => {
    const created = await svc.transactions.create({
      ...base,
      amount: 10_001,
      date: TODAY,
      paymentMethod: 'credit',
      cardId: CARD.verde, // fecha dia 15: dia 10 ainda entra na fatura de 2026-12
      installments: 3,
    });
    expect(created.map((t) => t.amount)).toEqual([3_335, 3_333, 3_333]);
    expect(created.map((t) => t.installment)).toEqual([
      { n: 1, total: 3 },
      { n: 2, total: 3 },
      { n: 3, total: 3 },
    ]);
    expect(new Set(created.map((t) => t.purchaseId)).size).toBe(1);
    expect(created.every((t) => t.status === 'pending' && t.accountId === undefined)).toBe(true);
    const invoices = await svc.cards.listInvoices(CARD.verde);
    const dec = invoices.find((i) => i.month === '2026-12');
    const feb = invoices.find((i) => i.month === '2027-02');
    expect(dec?.transactions.some((t) => t.id === created[0]?.id)).toBe(true);
    expect(feb?.transactions.some((t) => t.id === created[2]?.id)).toBe(true);
  });

  it('compra no crédito NÃO mexe no saldo; débito/pix de hoje já nasce pago e mexe', async () => {
    const before = await balanceOf(ACC.checking);
    await svc.transactions.create({ ...base, amount: 7_000, date: TODAY, paymentMethod: 'credit', cardId: CARD.agil });
    expect(await balanceOf(ACC.checking)).toBe(before);

    const [pix] = await svc.transactions.create({
      ...base,
      amount: 2_500,
      date: TODAY,
      paymentMethod: 'pix',
      accountId: ACC.checking,
    });
    expect(pix?.status).toBe('paid');
    expect(await balanceOf(ACC.checking)).toBe(before - 2_500);
  });

  it('valida regras: crédito sem cartão, crédito com conta, valor zero, categoria de tipo errado', async () => {
    const bad = async (patch: object) =>
      svc.transactions.create({
        ...base,
        amount: 1_000,
        date: TODAY,
        paymentMethod: 'pix',
        accountId: ACC.checking,
        ...patch,
      });
    await expect(bad({ paymentMethod: 'credit', accountId: undefined })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ paymentMethod: 'credit', cardId: CARD.agil })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ amount: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ categoryId: CAT.salario })).rejects.toBeInstanceOf(ValidationError);
    await expect(bad({ categoryId: 'nao-existe' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('mensagens de validação em português', async () => {
    const error = await svc.transactions
      .create({ ...base, amount: 0, date: TODAY, paymentMethod: 'pix', accountId: ACC.checking })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.message).toBe('O valor deve ser maior que zero.');
  });

  it('não aceita compra em fatura já paga', async () => {
    await expect(
      svc.transactions.create({
        ...base,
        amount: 1_000,
        date: '2026-10-01',
        paymentMethod: 'credit',
        cardId: CARD.nuvem,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('filtros combináveis: mês, categoria, tag, cartão, faixa de valor, texto, kind e status', async () => {
    const all = await svc.transactions.list();
    const nov = await svc.transactions.list({ month: '2026-11' });
    expect(nov.length).toBeGreaterThan(10);
    expect(nov.every((t) => t.date.startsWith('2026-11'))).toBe(true);
    expect(nov.length).toBeLessThan(all.length);

    const ifood = await svc.transactions.list({ tagIds: [TAG.ifood], month: '2026-11', kind: 'variable' });
    expect(ifood.length).toBeGreaterThan(0);
    expect(ifood.every((t) => t.tagIds.includes(TAG.ifood) && t.kind === 'variable')).toBe(true);

    const range = await svc.transactions.list({ minAmount: 20_000, maxAmount: 30_000 });
    expect(range.every((t) => t.amount >= 20_000 && t.amount <= 30_000)).toBe(true);
    expect(range.length).toBeGreaterThan(0);

    const byCard = await svc.transactions.list({ cardId: CARD.agil, categoryIds: [CAT.alimentacao] });
    expect(byCard.every((t) => t.cardId === CARD.agil && t.categoryId === CAT.alimentacao)).toBe(true);

    const text = await svc.transactions.list({ text: 'MUSICAMAIS' });
    expect(text.length).toBeGreaterThan(0);
    const accent = await svc.transactions.list({ text: 'musicamais' });
    expect(accent).toEqual(text);
    const noAccent = await svc.transactions.list({ text: 'condominio' });
    expect(noAccent.every((t) => t.description === 'Condomínio')).toBe(true);
    expect(noAccent.length).toBeGreaterThan(0);

    const period = await svc.transactions.list({ from: '2026-12-01', to: '2026-12-10', kind: ['income', 'fixed'] });
    expect(period.every((t) => t.date >= '2026-12-01' && t.date <= '2026-12-10' && t.kind !== 'variable')).toBe(true);

    expect(await svc.transactions.list({ month: '2026-12', text: 'zzzz-nada' })).toEqual([]);
  });

  it('pendente com data passada aparece como atrasado e o filtro de status usa o efetivo', async () => {
    const [bill] = await svc.transactions.create({
      ...base,
      kind: 'fixed',
      amount: 9_990,
      date: '2026-12-01',
      paymentMethod: 'pix',
      accountId: ACC.checking,
      status: 'pending',
    });
    expect(bill?.status).toBe('overdue');
    const overdue = await svc.transactions.list({ status: 'overdue', month: '2026-12' });
    expect(overdue.some((t) => t.id === bill?.id)).toBe(true);
  });

  it('markPaid usa a conta do lançamento, move o saldo e markPending desfaz', async () => {
    const [bill] = await svc.transactions.create({
      ...base,
      kind: 'fixed',
      amount: 9_990,
      date: '2026-12-20',
      paymentMethod: 'pix',
      accountId: ACC.checking,
    });
    expect(bill?.status).toBe('pending'); // data futura
    const before = await balanceOf(ACC.checking);
    const paid = await svc.transactions.markPaid(bill?.id ?? '');
    expect(paid.status).toBe('paid');
    expect(await balanceOf(ACC.checking)).toBe(before - 9_990);
    await svc.transactions.markPending(bill?.id ?? '');
    expect(await balanceOf(ACC.checking)).toBe(before);
  });

  it('markPaid em compra no crédito é recusado', async () => {
    const [credit] = await svc.transactions.list({ cardId: CARD.agil, status: 'pending' });
    await expect(svc.transactions.markPaid(credit?.id ?? '', { accountId: ACC.checking })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('editar descrição de uma parcela vale para a compra toda; valor só da parcela', async () => {
    const created = await svc.transactions.create({
      ...base,
      amount: 30_000,
      date: TODAY,
      paymentMethod: 'credit',
      cardId: CARD.agil, // fecha dia 28
      installments: 3,
    });
    const second = created[1];
    await svc.transactions.update(second?.id ?? '', { description: 'Renomeada', amount: 11_000 });
    const purchase = await svc.transactions.list({ purchaseId: created[0]?.purchaseId });
    expect(purchase.map((t) => t.description)).toEqual(['Renomeada', 'Renomeada', 'Renomeada']);
    expect(purchase.find((t) => t.id === second?.id)?.amount).toBe(11_000);
    expect(purchase.find((t) => t.id === created[0]?.id)?.amount).toBe(10_000);
  });

  it('remove uma parcela ou a compra inteira', async () => {
    const created = await svc.transactions.create({
      ...base,
      amount: 30_000,
      date: TODAY,
      paymentMethod: 'credit',
      cardId: CARD.agil,
      installments: 3,
    });
    await svc.transactions.remove(created[0]?.id ?? '');
    expect(await svc.transactions.list({ purchaseId: created[0]?.purchaseId })).toHaveLength(2);
    await svc.transactions.remove(created[1]?.id ?? '', { wholePurchase: true });
    expect(await svc.transactions.list({ purchaseId: created[0]?.purchaseId })).toEqual([]);
  });

  it('não altera nem remove compra de fatura já paga', async () => {
    const paidTx = readState().transactions.find((t) => t.cardId === CARD.nuvem && t.status === 'paid');
    expect(paidTx).toBeDefined();
    await expect(svc.transactions.update(paidTx?.id ?? '', { description: 'x' })).rejects.toBeInstanceOf(ConflictError);
    await expect(svc.transactions.remove(paidTx?.id ?? '')).rejects.toBeInstanceOf(ConflictError);
  });
});

describe('dívidas', () => {
  it('pagar parcela: marca a próxima, tira da conta, soma ao contador e atualiza a meta vinculada', async () => {
    const debtBefore = await svc.debts.get(DEBT.car);
    const before = await balanceOf(ACC.checking);
    const goalBefore = await svc.goals.get(GOAL.carPayoff);

    const result = await svc.debts.payInstallment({ debtId: DEBT.car, accountId: ACC.checking });
    expect(result.debt.installmentsPaid).toBe(debtBefore.installmentsPaid + 1);
    expect(result.transaction.status).toBe('paid');
    expect(result.transaction.installment?.n).toBe(debtBefore.installmentsPaid + 1);
    expect(await balanceOf(ACC.checking)).toBe(before - debtBefore.installmentAmount);

    const goalAfter = await svc.goals.get(GOAL.carPayoff);
    expect(goalAfter.current).toBe(goalBefore.current + debtBefore.installmentAmount);
  });

  it('desfazer o pagamento volta o contador', async () => {
    const debtBefore = await svc.debts.get(DEBT.student);
    const { transaction } = await svc.debts.payInstallment({ debtId: DEBT.student, accountId: ACC.checking });
    await svc.transactions.markPending(transaction.id);
    expect((await svc.debts.get(DEBT.student)).installmentsPaid).toBe(debtBefore.installmentsPaid);
  });

  it('criar dívida gera as parcelas restantes como pendentes', async () => {
    const debt = await svc.debts.create({
      name: 'Notebook financiado',
      type: 'installment',
      installmentAmount: 25_000,
      installmentsTotal: 10,
      installmentsPaid: 4,
      dueDay: 15,
      categoryId: CAT.compras,
    });
    expect(debt.totalAmount).toBe(250_000);
    const installments = await svc.debts.listInstallments(debt.id);
    expect(installments.map((t) => t.installment?.n)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(installments[0]?.date).toBe('2026-12-15');
    expect(installments[5]?.date).toBe('2027-05-15');
  });

  it('dívida quitada não aceita pagamento; dívida com meta vinculada não é removida', async () => {
    await expect(svc.debts.remove(DEBT.car)).rejects.toBeInstanceOf(ConflictError);
    const debt = await svc.debts.create({
      name: 'Pequena',
      type: 'loan',
      installmentAmount: 1_000,
      installmentsTotal: 1,
      dueDay: 20,
      categoryId: CAT.outros,
    });
    await svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking });
    await expect(svc.debts.payInstallment({ debtId: debt.id, accountId: ACC.checking })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});

describe('metas', () => {
  it('lista com progresso: uma concluída, uma atrasada, ordenadas por prioridade', async () => {
    const goals = await svc.goals.listWithProgress();
    expect(goals.map((g) => g.goal.priority)).toEqual([1, 2, 3, 4]);
    expect(goals.find((g) => g.goal.id === GOAL.laptop)?.pace).toBe('done');
    expect(goals.find((g) => g.goal.id === GOAL.trip)?.pace).toBe('behind');
    const trip = goals.find((g) => g.goal.id === GOAL.trip);
    expect(trip?.monthlyNeeded).toBeGreaterThan(0);
  });

  it('aporte cruza marcos e conclui a meta', async () => {
    const trip = await svc.goals.get(GOAL.trip);
    const toFirst = Math.ceil(trip.target * 0.5) - trip.current; // leva até 50%
    const half = await svc.goals.addContribution({ goalId: GOAL.trip, amount: toFirst });
    expect(half.newMilestones).toEqual(trip.milestonesReached.includes(25) ? [50] : [25, 50]);
    expect(half.completed).toBe(false);

    const rest = trip.target - (trip.current + toFirst);
    const done = await svc.goals.addContribution({ goalId: GOAL.trip, amount: rest });
    expect(done.completed).toBe(true);
    expect(done.newMilestones).toContain(100);
    expect(done.goal.goal.status).toBe('done');
    expect(done.goal.pace).toBe('done');
    // A data do aporte que concluiu a meta é a base da janela de comemoração do Fox
    expect(done.goal.lastContributionDate).toBe(TODAY);
    await expect(svc.goals.addContribution({ goalId: GOAL.trip, amount: 100 })).rejects.toBeInstanceOf(ConflictError);
  });

  it('metas vinculadas não recebem aporte manual', async () => {
    await expect(svc.goals.addContribution({ goalId: GOAL.reserve, amount: 1_000 })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('meta vinculada a investimentos acompanha o valor atual do investimento', async () => {
    const goal = await svc.goals.get(GOAL.reserve);
    expect(goal.current).toBe((await svc.investments.get(INV.reserve)).currentAmount);
    await svc.investments.update(INV.reserve, { currentAmount: goal.current + 5_000 });
    expect((await svc.goals.get(GOAL.reserve)).current).toBe(goal.current + 5_000);
  });

  it('pausar, retomar e arquivar', async () => {
    expect((await svc.goals.pause(GOAL.trip)).status).toBe('paused');
    await expect(svc.goals.addContribution({ goalId: GOAL.trip, amount: 100 })).rejects.toBeInstanceOf(ConflictError);
    expect((await svc.goals.resume(GOAL.trip)).status).toBe('active');
    expect((await svc.goals.archive(GOAL.trip)).status).toBe('archived');
    expect((await svc.goals.list()).some((g) => g.id === GOAL.trip)).toBe(false);
    expect((await svc.goals.list({ includeArchived: true })).some((g) => g.id === GOAL.trip)).toBe(true);
    expect((await svc.goals.resume(GOAL.trip)).status).toBe('active');
  });

  it('reordenar muda as prioridades; duplicar zera o progresso', async () => {
    const ordered = await svc.goals.reorder([GOAL.carPayoff, GOAL.trip]);
    expect(ordered.map((g) => g.id).slice(0, 2)).toEqual([GOAL.carPayoff, GOAL.trip]);
    expect(ordered.map((g) => g.priority)).toEqual([1, 2, 3, 4]);

    const copy = await svc.goals.duplicate(GOAL.laptop);
    expect(copy.name).toBe('Entrada do notebook novo (cópia)');
    expect(copy.status).toBe('active');
    const progress = await svc.goals.get(copy.id);
    expect(progress.current).toBe(0);
    expect(copy.priority).toBe(5);
  });

  it('criar meta valida o modo de alimentação', async () => {
    const input = {
      name: 'Bike',
      targetAmount: 200_000,
      deadline: '2027-06-30',
      kind: 'purchase',
      icon: 'Bike',
      color: '#123456',
      fundingMode: 'monthly',
    } as const;
    await expect(svc.goals.create(input)).rejects.toBeInstanceOf(ValidationError); // falta o aporte mensal
    const goal = await svc.goals.create({ ...input, monthlyContribution: 20_000 });
    expect(goal).toMatchObject({ status: 'active', milestones: [25, 50, 75, 100], initialAmount: 0, createdAt: TODAY });
  });
});

describe('categorias, tags, configurações e relatórios', () => {
  it('arquivar categoria em vez de excluir; reordenar', async () => {
    await svc.categories.archive(CAT.outros);
    expect((await svc.categories.list()).some((c) => c.id === CAT.outros)).toBe(false);
    expect((await svc.categories.list({ includeArchived: true })).some((c) => c.id === CAT.outros)).toBe(true);
    await expect(
      svc.transactions.create({
        kind: 'variable',
        amount: 1_000,
        date: TODAY,
        description: 'x',
        categoryId: CAT.outros,
        paymentMethod: 'pix',
        accountId: ACC.checking,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const reordered = await svc.categories.reorder([CAT.lazer, CAT.moradia]);
    expect(reordered.slice(0, 2).map((c) => c.id)).toEqual([CAT.lazer, CAT.moradia]);
  });

  it('remover tag tira dela dos lançamentos', async () => {
    expect((await svc.transactions.list({ tagIds: [TAG.uber] })).length).toBeGreaterThan(0);
    await svc.tags.remove(TAG.uber);
    expect((await svc.transactions.list()).some((t) => t.tagIds.includes(TAG.uber))).toBe(false);
  });

  it('tags com nome repetido são recusadas', async () => {
    await expect(svc.tags.create({ name: 'IFOOD', color: '#111111' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('settings: atualiza só o que veio no patch', async () => {
    const updated = await svc.settings.update({ reducedMotion: true });
    expect(updated).toMatchObject({ reducedMotion: true, theme: 'system', mascotEnabled: true });
    await expect(svc.settings.update({ monthStartDay: 31 })).rejects.toBeInstanceOf(ValidationError);
  });

  it('resumo do mês: carteira, sobra, semáforo e patrimônio batem com a lib', async () => {
    const overview = await svc.reports.monthOverview('2026-12');
    const state = readState();
    expect(overview.wallet).toBe(walletTotal(state.accounts, state));
    expect(overview.leftover).toBe(overview.wallet - overview.expenses.toPay);
    expect(['green', 'yellow', 'red']).toContain(overview.leftoverStatus);
    expect(overview.netWorth.total).toBe(
      overview.netWorth.wallet + overview.netWorth.investments - overview.netWorth.debts,
    );
    expect(state.accounts.reduce((s, a) => s + accountBalance(a, state), 0)).toBe(overview.wallet);
  });

  it('sobra: mês passado não tem; mês futuro parte da carteira projetada no início dele', async () => {
    const past = await svc.reports.monthOverview('2026-06');
    expect(past.leftover).toBeNull();
    expect(past.leftoverStatus).toBeNull();
    expect(past.monthWallet).toBeNull();

    const current = await svc.reports.monthOverview('2026-12');
    expect(current.monthWallet).toBe(current.wallet);

    const feb = await svc.reports.monthOverview('2027-02');
    const projection = await svc.reports.projection(2);
    const endOfJanuary = projection.points[1]?.balance;
    expect(feb.monthWallet).toBe(endOfJanuary);
    expect(feb.leftover).toBe((endOfJanuary ?? 0) - feb.expenses.toPay);
  });

  it('fluxo de caixa: 6 meses em ordem, terminando no mês pedido', async () => {
    const flow = await svc.reports.cashFlow('2026-12', 6);
    expect(flow.map((p) => p.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    for (const p of flow) expect(p.balance).toBe(p.income - p.expenses);
  });

  it('dicas: filtra por tag e por estado do Fox', async () => {
    expect((await svc.tips.list()).length).toBeGreaterThanOrEqual(20);
    const reserve = await svc.tips.list({ tag: 'reserva' });
    expect(reserve.length).toBeGreaterThan(0);
    expect(reserve.every((t) => t.tags.includes('reserva'))).toBe(true);
    const alert = await svc.tips.list({ triggerStatus: 'alert' });
    expect(alert.every((t) => t.triggerStatus === 'alert')).toBe(true);
  });

  it('mês inválido nos relatórios é recusado', async () => {
    await expect(svc.reports.monthOverview('dezembro')).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('Etapa 4: desvincular tag e exportar dados', () => {
  it('unlinkCategory transforma a tag vinculada em livre e persiste', async () => {
    const before = (await svc.tags.list()).find((t) => t.id === TAG.ifood);
    expect(before?.categoryId).toBe(CAT.alimentacao);
    const tag = await svc.tags.unlinkCategory(TAG.ifood);
    expect('categoryId' in tag).toBe(false);
    const after = (await svc.tags.list()).find((t) => t.id === TAG.ifood);
    expect(after?.categoryId).toBeUndefined();
    await expect(svc.tags.unlinkCategory('nao-existe')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('exportAll devolve uma cópia completa do estado', async () => {
    const data = await svc.data.exportAll();
    expect(data.categories.length).toBeGreaterThan(0);
    expect(data.transactions.length).toBeGreaterThan(0);
    expect(data.settings.displayName).toBeTypeOf('string');
    data.categories.length = 0; // mexer na cópia não muda o estado
    expect((await svc.data.exportAll()).categories.length).toBeGreaterThan(0);
  });
});

describe('correções: investimentos, categorias, metas e projeção', () => {
  const investment = {
    name: 'CDB teste',
    type: 'cdb',
    institution: 'Banco Teste',
    investedAmount: 100_000,
    currentAmount: 100_000,
    date: '2026-12-01',
    maturity: '2027-05-10',
    liquidity: 'at_maturity',
  } as const;

  it('editar com vencimento null apaga o vencimento', async () => {
    const created = await svc.investments.create(investment);
    const result = await svc.investments.update(created.id, { maturity: null });
    expect('maturity' in result).toBe(false);
    expect('maturity' in (await svc.investments.get(created.id))).toBe(false);
  });

  it('vencimento antes da data da aplicação é recusado no create e no update', async () => {
    await expect(svc.investments.create({ ...investment, maturity: '2026-01-01' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const created = await svc.investments.create(investment);
    await expect(svc.investments.update(created.id, { date: '2030-01-01' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('não troca o tipo de uma categoria que já tem lançamentos', async () => {
    await expect(svc.categories.update(CAT.alimentacao, { kind: 'income' })).rejects.toBeInstanceOf(ConflictError);
    expect((await svc.categories.update(CAT.alimentacao, { name: 'Comida' })).name).toBe('Comida');
  });

  it('cenário inválido da projeção é recusado', async () => {
    await expect(
      svc.reports.projection(12, { cortePorCategoria: { [CAT.alimentacao]: Number.NaN } }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(svc.reports.projection(12, { rendaExtraMensal: 10.5 })).rejects.toBeInstanceOf(ValidationError);
  });

  it('meta que deixa de ser vinculada não valida o vínculo antigo', async () => {
    const goal = await svc.goals.create({
      name: 'Quitar estudos',
      targetAmount: 0,
      deadline: '2029-01-20',
      kind: 'payoff',
      icon: 'Banknote',
      color: '#123456',
      fundingMode: 'linkedDebt',
      linkedDebtId: DEBT.student,
    });
    await svc.goals.archive(goal.id);
    await svc.debts.update(DEBT.student, { type: 'recurring' });
    const saved = await svc.goals.update(goal.id, { fundingMode: 'manual', targetAmount: 100_000 });
    expect('linkedDebtId' in saved).toBe(false);
  });

  it('duplicar meta com nome longo mantém o limite de 60 caracteres', async () => {
    await svc.goals.update(GOAL.trip, { name: 'x'.repeat(60) });
    const copy = await svc.goals.duplicate(GOAL.trip);
    expect(copy.name.length).toBeLessThanOrEqual(60);
    expect(copy.name.endsWith(' (cópia)')).toBe(true);
    await expect(svc.goals.update(copy.id, { description: 'a' })).resolves.toBeDefined();
  });

  it('meta vinculada guarda o valor do vínculo na criação como ponto de partida', async () => {
    const reserve = await svc.investments.get(INV.reserve);
    const goal = await svc.goals.create({
      name: 'Reserva nova',
      targetAmount: reserve.currentAmount * 2,
      deadline: '2028-12-10',
      kind: 'reserve',
      icon: 'ShieldCheck',
      color: '#123456',
      fundingMode: 'linkedInvestments',
      linkedInvestmentIds: [INV.reserve],
    });
    expect(goal.initialAmount).toBe(reserve.currentAmount);
    expect((await svc.goals.get(goal.id)).pace).toBe('onTrack');
    // Editar só o nome (o formulário manda initialAmount undefined) não mexe no ponto de partida.
    const renamed = await svc.goals.update(goal.id, { name: 'Reserva', initialAmount: undefined });
    expect(renamed.initialAmount).toBe(reserve.currentAmount);
  });

  it('seed: reserva e carro não aparecem adiantados sem dinheiro novo', async () => {
    const goals = await svc.goals.listWithProgress();
    expect(goals.find((g) => g.goal.id === GOAL.reserve)?.pace).not.toBe('ahead');
    expect(goals.find((g) => g.goal.id === GOAL.carPayoff)?.pace).toBe('onTrack');
  });
});
