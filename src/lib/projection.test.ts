import { describe, expect, it } from 'vitest';

import type { Account, Card, Debt, Goal, Transaction } from '@/types/entities';

import { expenseTotalsByCategory, movesWallet, projectBalance, upcomingBills, type ProjectionData } from './projection';

const TODAY = '2026-12-10';

const tx = (partial: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'date'>): Transaction => ({
  kind: 'variable',
  description: partial.id,
  categoryId: 'outros',
  tagIds: [],
  paymentMethod: 'debit',
  accountId: 'a1',
  status: 'paid',
  ...partial,
});

const credit = (partial: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'date'>): Transaction =>
  tx({ paymentMethod: 'credit', accountId: undefined, cardId: 'c1', status: 'pending', ...partial });

const account = (initialBalance: number): Account => ({
  id: 'a1',
  name: 'Conta',
  type: 'checking',
  institution: 'Banco Aurora',
  initialBalance,
  color: '#FF5722',
  icon: 'Landmark',
  includeInWallet: true,
  archived: false,
});

const card: Card = {
  id: 'c1',
  nickname: 'Nuvem',
  bank: 'Banco Nuvem',
  brand: 'visa',
  last4: '1234',
  limit: 500_000,
  closingDay: 5,
  dueDay: 12,
  texture: 'black',
};

const loan: Debt = {
  id: 'd1',
  name: 'Empréstimo',
  type: 'loan',
  totalAmount: 500_000,
  installmentAmount: 50_000,
  installmentsTotal: 10,
  installmentsPaid: 7,
  dueDay: 15,
  categoryId: 'fin',
};

const monthlyGoal: Goal = {
  id: 'g1',
  name: 'Notebook',
  targetAmount: 300_000,
  initialAmount: 0,
  deadline: '2027-01-31',
  createdAt: '2026-06-01',
  kind: 'purchase',
  icon: 'Laptop',
  color: '#14B8A6',
  description: '',
  fundingMode: 'monthly',
  monthlyContribution: 20_000,
  milestones: [25, 50, 75, 100],
  priority: 1,
  status: 'active',
};

const monthly = { frequency: 'monthly' } as const;

/**
 * Carteira hoje: 1.036.000 + 500.000 (salário) − 200.000 (aluguel) − 270.000 (variáveis) − 50.000 (parcela 7)
 * − 9.000 (academia) − 7.000 (fatura de outubro) = 1.000.000 (R$ 10.000).
 */
const data: ProjectionData = {
  accounts: [account(1_036_000)],
  cards: [card],
  debts: [loan],
  goals: [monthlyGoal, { ...monthlyGoal, id: 'g2', status: 'paused' }],
  goalContributions: [],
  transfers: [],
  balanceAdjustments: [],
  invoicePayments: [
    { id: 'p1', cardId: 'c1', accountId: 'a1', invoiceMonth: '2026-10', amount: 7_000, date: '2026-10-12' },
  ],
  transactions: [
    // Variáveis dos 3 meses anteriores: lazer 90.000/3 = 30.000; mercado 180.000/3 = 60.000 → 90.000/mês
    tx({ id: 'v1', amount: 30_000, date: '2026-09-10', categoryId: 'lazer' }),
    tx({ id: 'v2', amount: 60_000, date: '2026-10-10', categoryId: 'lazer' }),
    tx({ id: 'v3', amount: 90_000, date: '2026-10-11', categoryId: 'mercado' }),
    tx({ id: 'v4', amount: 90_000, date: '2026-11-11', categoryId: 'mercado' }),
    // Parcelado em 3x (fora da média; parcelas nas faturas de dez, jan e fev, vencendo dia 12)
    ...[1, 2, 3].map((n) =>
      credit({
        id: `parc${n}`,
        amount: 10_000,
        date: '2026-11-20',
        categoryId: 'compras',
        installment: { n, total: 3 },
        invoiceMonth: n === 1 ? '2026-12' : `2027-0${n - 1}`,
      }),
    ),
    // Fatura de outubro, já paga
    credit({ id: 'out', kind: 'fixed', amount: 7_000, date: '2026-10-01', invoiceMonth: '2026-10', status: 'paid' }),
    // Salário: pago em dez, previsto em jan (fev e mar vêm da recorrência)
    tx({
      id: 'sal12',
      kind: 'income',
      amount: 500_000,
      date: '2026-12-05',
      categoryId: 'salario',
      recurrence: monthly,
    }),
    tx({
      id: 'sal01',
      kind: 'income',
      amount: 500_000,
      date: '2027-01-05',
      categoryId: 'salario',
      recurrence: monthly,
      status: 'pending',
      description: 'sal12',
    }),
    // Aluguel: pago em dez, previsto em jan (fev e mar pela recorrência)
    tx({
      id: 'alug12',
      kind: 'fixed',
      amount: 200_000,
      date: '2026-12-08',
      categoryId: 'moradia',
      recurrence: monthly,
      description: 'Aluguel',
    }),
    tx({
      id: 'alug01',
      kind: 'fixed',
      amount: 200_000,
      date: '2027-01-08',
      categoryId: 'moradia',
      recurrence: monthly,
      status: 'pending',
      description: 'Aluguel',
    }),
    // Série parada desde setembro: não se repete
    tx({ id: 'acad', kind: 'fixed', amount: 9_000, date: '2026-09-03', recurrence: monthly }),
    // Conta atrasada de novembro (entra em dezembro) e variável pendente de dezembro
    tx({ id: 'atras', kind: 'fixed', amount: 10_000, date: '2026-11-20', status: 'pending', categoryId: 'moradia' }),
    tx({ id: 'pend', amount: 5_000, date: '2026-12-20', status: 'pending', categoryId: 'mercado' }),
    // Empréstimo: parcela 7 paga, 8 lançada; 9 e 10 vêm depois
    tx({
      id: 'emp7',
      kind: 'fixed',
      amount: 50_000,
      date: '2026-11-15',
      debtId: 'd1',
      installment: { n: 7, total: 10 },
      categoryId: 'fin',
    }),
    tx({
      id: 'emp8',
      kind: 'fixed',
      amount: 50_000,
      date: '2026-12-15',
      debtId: 'd1',
      installment: { n: 8, total: 10 },
      categoryId: 'fin',
      status: 'pending',
    }),
  ],
};

describe('projectBalance', () => {
  it('acumula o saldo mês a mês a partir da carteira de hoje', () => {
    const result = projectBalance(data, { today: TODAY, months: 4 });
    expect(result.points).toEqual([
      // dez: atrasada 10.000 + pendente 5.000 + parcela 8 50.000 + fatura 10.000 + variáveis 90.000×21/31 = 60.968
      //      + aporte da meta 20.000 = 155.968
      { month: '2026-12', income: 0, expenses: 155_968, balance: 844_032 },
      // jan: aluguel 200.000 + parcela 9 50.000 + fatura 10.000 + variáveis 90.000 + aporte 20.000
      { month: '2027-01', income: 500_000, expenses: 370_000, balance: 974_032 },
      // fev: aluguel (recorrência) + parcela 10 + última parcela do cartão + variáveis; a meta acabou em jan
      { month: '2027-02', income: 500_000, expenses: 350_000, balance: 1_124_032 },
      // mar: empréstimo quitado, cartão sem parcelas
      { month: '2027-03', income: 500_000, expenses: 290_000, balance: 1_334_032 },
    ]);
    expect(result.firstNegativeMonth).toBeNull();
  });

  it('aplica o cenário: corte por categoria, renda extra e aporte extra', () => {
    const result = projectBalance(data, {
      today: TODAY,
      months: 2,
      scenario: { cortePorCategoria: { lazer: 50 }, rendaExtraMensal: 10_000, aporteExtraMensal: 5_000 },
    });
    // variáveis: lazer 15.000 + mercado 60.000 = 75.000; dez: 75.000×21/31 = 50.806
    expect(result.points).toEqual([
      { month: '2026-12', income: 10_000, expenses: 150_806, balance: 859_194 },
      { month: '2027-01', income: 510_000, expenses: 360_000, balance: 1_009_194 },
    ]);
  });

  it('aponta o primeiro mês negativo e projeta dívida sem parcelas lançadas', () => {
    const result = projectBalance(
      {
        ...data,
        accounts: [account(100_000)],
        goals: [],
        invoicePayments: [],
        debts: [{ ...loan, id: 'd2', installmentAmount: 10_000, installmentsTotal: 12, installmentsPaid: 10 }],
        transactions: [tx({ id: 'x', kind: 'fixed', amount: 150_000, date: '2027-01-08', status: 'pending' })],
      },
      { today: TODAY, months: 3 },
    );
    expect(result.points.map((p) => p.balance)).toEqual([90_000, -70_000, -70_000]);
    expect(result.firstNegativeMonth).toBe('2027-01');
  });
});

describe('projectBalance: regras de caixa', () => {
  // Cartão que fecha dia 20 e vence dia 5 do mês seguinte.
  const card20: Card = { ...card, closingDay: 20, dueDay: 5 };
  const base: ProjectionData = {
    accounts: [account(0)],
    cards: [card20],
    debts: [],
    goals: [],
    goalContributions: [],
    transfers: [],
    balanceAdjustments: [],
    invoicePayments: [],
    transactions: [],
  };
  const expensesOf = (patch: Partial<ProjectionData>, months = 3) =>
    projectBalance({ ...base, ...patch }, { today: TODAY, months }).points.map((p) => p.expenses);

  it('assinatura no crédito entra no vencimento da fatura, sem contar em dobro', () => {
    const sub = credit({
      id: 'sub',
      kind: 'fixed',
      amount: 10_000,
      date: '2026-11-25',
      invoiceMonth: '2026-12',
      recurrence: monthly,
    });
    // 25/11 → fatura de dez, vence 05/01; 25/12 (simulada) → fatura de jan, vence 05/02
    expect(expensesOf({ transactions: [sub] })).toEqual([0, 10_000, 10_000]);
  });

  it('média de variáveis no crédito entra no vencimento da fatura em que cada dia cairia', () => {
    const transactions = ['2026-09', '2026-10', '2026-11'].map((m) =>
      credit({ id: `v${m}`, amount: 31_000, date: `${m}-10`, invoiceMonth: m }),
    );
    const invoicePayments = ['2026-09', '2026-10', '2026-11'].map((m) => ({
      id: `p${m}`,
      cardId: 'c1',
      accountId: 'a1',
      invoiceMonth: m,
      amount: 31_000,
      date: `${m}-28`,
    }));
    // R$ 310/dia. Dez: dias 11–19 → fatura dez (vence jan), 20–31 → fatura jan (vence fev).
    // Jan: dias 1–19 → fev; 20–31 → mar.
    expect(expensesOf({ transactions, invoicePayments })).toEqual([0, 9_000, 12_000 + 19_000]);
  });

  it('variável recorrente fica fora da média (já entra pela série)', () => {
    const gym = (date: string, status: Transaction['status']) =>
      tx({ id: `g${date}`, description: 'Pilates', amount: 10_000, date, status, recurrence: monthly });
    const transactions = [
      gym('2026-09-15', 'paid'),
      gym('2026-10-15', 'paid'),
      gym('2026-11-15', 'paid'),
      gym('2026-12-15', 'pending'),
      gym('2027-01-15', 'pending'),
    ];
    expect(expensesOf({ transactions }, 2)).toEqual([10_000, 10_000]);
  });

  it('série anual projeta o próximo aniversário', () => {
    const fee = tx({
      id: 'anual',
      kind: 'fixed',
      amount: 50_000,
      date: '2025-12-15',
      recurrence: { frequency: 'yearly' },
    });
    expect(expensesOf({ transactions: [fee] }, 2)).toEqual([50_000, 0]);
  });

  it('ignora receitas e despesas de conta fora da carteira', () => {
    const outside: Account = { ...account(0), id: 'a2', includeInWallet: false };
    const transactions = [
      tx({ id: 'in', kind: 'income', amount: 50_000, date: '2026-12-20', status: 'pending', accountId: 'a2' }),
      tx({ id: 'out', kind: 'fixed', amount: 20_000, date: '2026-12-21', status: 'pending', accountId: 'a2' }),
      tx({
        id: 'rec',
        kind: 'income',
        amount: 30_000,
        date: '2026-12-05',
        accountId: 'a2',
        recurrence: monthly,
      }),
    ];
    const result = projectBalance(
      { ...base, accounts: [account(0), outside], transactions },
      { today: TODAY, months: 2 },
    );
    expect(result.points.map((p) => [p.income, p.expenses])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });

  it('duas séries com o mesmo nome no mesmo mês seguem separadas', () => {
    const transactions = [10_000, 20_000].map((amount) =>
      tx({ id: `t${amount}`, description: 'Taxa', kind: 'fixed', amount, date: '2026-11-25', recurrence: monthly }),
    );
    expect(expensesOf({ transactions }, 2)).toEqual([30_000, 30_000]);
  });

  it('respeita a data final completa da recorrência', () => {
    const fee = tx({
      id: 'mens',
      kind: 'fixed',
      amount: 10_000,
      date: '2026-11-25',
      recurrence: { frequency: 'monthly', endDate: '2026-12-01' },
    });
    expect(expensesOf({ transactions: [fee] }, 2)).toEqual([0, 0]);
  });

  it('aporte mensal da meta para no alvo', () => {
    const done: Goal = { ...monthlyGoal, id: 'done', targetAmount: 480_000, initialAmount: 480_000 };
    const almost: Goal = {
      ...monthlyGoal,
      id: 'almost',
      targetAmount: 480_000,
      initialAmount: 380_000,
      monthlyContribution: 40_000,
      deadline: '2027-12-31',
    };
    const goalContributions = [{ id: 'c', goalId: 'almost', amount: 20_000, date: '2026-11-01' }];
    // faltam 80.000: 40.000 em dez, 40.000 em jan e nada depois; a meta concluída não aporta
    expect(expensesOf({ goals: [done, almost], goalContributions })).toEqual([40_000, 40_000, 0]);
  });

  it('aporte do mês já registrado não entra de novo no mês atual', () => {
    const goal: Goal = {
      ...monthlyGoal,
      id: 'paid',
      targetAmount: 480_000,
      initialAmount: 0,
      monthlyContribution: 40_000,
      deadline: '2027-12-31',
    };
    const goalContributions = [{ id: 'c', goalId: 'paid', amount: 40_000, date: '2026-12-05' }];
    expect(expensesOf({ goals: [goal], goalContributions })).toEqual([0, 40_000, 40_000]);
  });
});

describe('movesWallet', () => {
  it('crédito e contas da carteira contam; conta fora da carteira ou arquivada não', () => {
    const inWallet = movesWallet([
      account(0),
      { ...account(0), id: 'vale', includeInWallet: false },
      { ...account(0), id: 'velha', archived: true },
    ]);
    expect(inWallet(tx({ id: '1', amount: 1, date: '2026-12-01' }))).toBe(true);
    expect(inWallet(credit({ id: '2', amount: 1, date: '2026-12-01' }))).toBe(true);
    expect(inWallet(tx({ id: '3', amount: 1, date: '2026-12-01', accountId: 'vale' }))).toBe(false);
    expect(inWallet(tx({ id: '4', amount: 1, date: '2026-12-01', accountId: 'velha' }))).toBe(false);
  });
});

describe('expenseTotalsByCategory', () => {
  it('soma por categoria e mês, com o crédito no mês do vencimento da fatura', () => {
    const totals = expenseTotalsByCategory(data, ['2026-12', '2027-01']);
    expect(Object.fromEntries(totals)).toEqual({
      moradia: [200_000, 200_000],
      mercado: [5_000, 0],
      fin: [50_000, 0],
      compras: [10_000, 10_000],
    });
  });
});

describe('upcomingBills', () => {
  it('lista atrasadas e as que vencem nos próximos dias, com faturas não pagas', () => {
    const bills = upcomingBills(data, TODAY, 15);
    expect(bills.map((b) => [b.id, b.dueDate, b.amount, b.status, b.daysUntil])).toEqual([
      ['atras', '2026-11-20', 10_000, 'overdue', -20],
      ['fatura:c1:2026-12', '2026-12-12', 10_000, 'upcoming', 2],
      ['emp8', '2026-12-15', 50_000, 'upcoming', 5],
      ['pend', '2026-12-20', 5_000, 'upcoming', 10],
    ]);
    expect(bills[1]?.description).toBe('Fatura Nuvem');
  });

  it('marca o que vence hoje', () => {
    expect(upcomingBills(data, '2026-12-12', 1).find((b) => b.kind === 'invoice')?.status).toBe('today');
  });
});

describe('mês financeiro (monthStartDay)', () => {
  const base = (transactions: Transaction[], cards: Card[] = []): ProjectionData => ({
    accounts: [account(100_000)],
    cards,
    debts: [],
    goals: [],
    goalContributions: [],
    transfers: [],
    balanceAdjustments: [],
    invoicePayments: [],
    transactions,
  });
  const bill = (id: string, date: string, amount: number) => tx({ id, kind: 'fixed', amount, date, status: 'pending' });
  const expensesOf = (d: ProjectionData, months: number, startDay: number, today = TODAY) =>
    projectBalance(d, { today, months, startDay });

  it('o primeiro ponto é o mês financeiro de hoje', () => {
    const d = base([]);
    expect(expensesOf(d, 1, 1).points[0]?.month).toBe('2026-12');
    expect(expensesOf(d, 1, 5).points[0]?.month).toBe('2026-12');
    expect(expensesOf(d, 1, 5, '2026-12-03').points[0]?.month).toBe('2026-11'); // 03/12 ainda é o mês que começou em 05/11
    expect(expensesOf(d, 1, 15).points[0]?.month).toBe('2026-11');
    expect(expensesOf(d, 1, 28).points[0]?.month).toBe('2026-11');
  });

  it.each([
    [1, [10_000, 12_000]],
    [5, [15_000, 7_000]],
    [15, [0, 22_000]],
    [28, [10_000, 12_000]],
  ])('contas a pagar caem no mês financeiro certo (início no dia %i)', (startDay, expected) => {
    // 20/12 (10.000), 03/01 (5.000) e 06/01 (7.000); hoje 10/12
    const d = base([bill('a', '2026-12-20', 10_000), bill('b', '2027-01-03', 5_000), bill('c', '2027-01-06', 7_000)]);
    expect(expensesOf(d, 2, startDay).points.map((p) => p.expenses)).toEqual(expected);
  });

  it('a média dos variáveis e os dias que faltam seguem o mês financeiro', () => {
    // 90.000 em 03/12: no mês de calendário é dezembro (fora da média); com início no dia 5 é novembro (dentro)
    const d = base([tx({ id: 'v', amount: 90_000, date: '2026-12-03', categoryId: 'mercado' })]);
    expect(expensesOf(d, 1, 1).points[0]?.expenses).toBe(0);
    // média 30.000/mês; faltam 25 dos 31 dias do mês financeiro (11/12 a 04/01)
    expect(expensesOf(d, 1, 5).points[0]?.expenses).toBe(Math.round((30_000 * 25) / 31));
    // histórico em outubro: com dia 1 faltam 21 dias de dezembro; com dia 5, 25 dias do mês que vai até 04/01
    const old = base([tx({ id: 'v', amount: 90_000, date: '2026-10-20', categoryId: 'mercado' })]);
    expect(expensesOf(old, 1, 1).points[0]?.expenses).toBe(Math.round((30_000 * 21) / 31));
    expect(expensesOf(old, 1, 5).points[0]?.expenses).toBe(Math.round((30_000 * 25) / 31));
  });

  it('recorrência repete o dia dentro do mês financeiro', () => {
    // Aluguel dia 3 pago em 03/12: com início no dia 5 ele é do mês financeiro de novembro
    const rent = tx({ id: 'r', kind: 'fixed', amount: 10_000, date: '2026-12-03', recurrence: monthly });
    const result = expensesOf(base([rent]), 3, 5);
    expect(result.points.map((p) => [p.month, p.expenses])).toEqual([
      ['2026-12', 10_000], // 03/01/2027
      ['2027-01', 10_000], // 03/02/2027
      ['2027-02', 10_000], // 03/03/2027
    ]);
  });

  it('a fatura do crédito pesa no mês financeiro do vencimento', () => {
    // Fecha 25, vence 03: a compra de 10/12 cai na fatura 2026-12, que vence em 03/01/2027
    const c: Card = { ...card, closingDay: 25, dueDay: 3 };
    const d = base([credit({ id: 'x', amount: 30_000, date: '2026-12-10' })], [c]);
    expect(expensesOf(d, 2, 1).points.map((p) => p.expenses)).toEqual([0, 30_000]);
    expect(expensesOf(d, 2, 5).points.map((p) => p.expenses)).toEqual([30_000, 0]);
  });

  it('gastos por categoria seguem o mês financeiro', () => {
    const d = [tx({ id: 'v', amount: 100, date: '2026-12-03', categoryId: 'x' })];
    expect(
      Object.fromEntries(expenseTotalsByCategory({ transactions: d, cards: [] }, ['2026-11', '2026-12'], 5)),
    ).toEqual({
      x: [100, 0],
    });
    expect(Object.fromEntries(expenseTotalsByCategory({ transactions: d, cards: [] }, ['2026-11', '2026-12']))).toEqual(
      {
        x: [0, 100],
      },
    );
  });
});
