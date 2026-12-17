import { describe, expect, it } from 'vitest';

import type { Account, AppData, Card, Debt, Investment, Transaction } from '@/types/entities';

import {
  accountBalance,
  accountBalanceAt,
  averageMonthlyExpenses,
  debtRemaining,
  effectiveStatus,
  emergencyReserveMonths,
  leftoverStatus,
  monthSummary,
  netWorth,
  projectedLeftover,
  walletTotal,
} from './balances';

const acc = (id: string, initialBalance: number, extra: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type: 'checking',
  institution: 'Banco Aurora',
  initialBalance,
  color: '#FF5722',
  icon: 'Landmark',
  includeInWallet: true,
  archived: false,
  ...extra,
});

const tx = (partial: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'date'>): Transaction => ({
  kind: 'variable',
  description: 'x',
  categoryId: 'cat',
  tagIds: [],
  paymentMethod: 'debit',
  accountId: 'a1',
  status: 'paid',
  ...partial,
});

const card: Card = {
  id: 'c1',
  nickname: 'Cartão',
  bank: 'Banco Nuvem',
  brand: 'visa',
  last4: '1234',
  limit: 500_000,
  closingDay: 5,
  dueDay: 12,
  texture: 'black',
};

type Ledger = Pick<AppData, 'transactions' | 'transfers' | 'balanceAdjustments' | 'invoicePayments'>;
const empty: Ledger = { transactions: [], transfers: [], balanceAdjustments: [], invoicePayments: [] };

describe('accountBalance', () => {
  it('inicial + entradas pagas + transferências + ajustes − saídas pagas − faturas', () => {
    const ledger: Ledger = {
      transactions: [
        tx({ id: '1', kind: 'income', amount: 500_000, date: '2026-12-05' }),
        tx({ id: '2', kind: 'fixed', amount: 150_000, date: '2026-12-08', paymentMethod: 'pix' }),
        tx({ id: '3', amount: 3_000, date: '2026-12-09', paymentMethod: 'debit' }),
        // não contam: pendente, de outra conta e crédito (mesmo "pago")
        tx({ id: '4', amount: 9_999, date: '2026-12-20', status: 'pending' }),
        tx({ id: '5', amount: 8_888, date: '2026-12-09', accountId: 'a2' }),
        tx({ id: '6', amount: 7_777, date: '2026-12-09', paymentMethod: 'credit', accountId: undefined, cardId: 'c1' }),
        tx({ id: '7', kind: 'income', amount: 1_000_000, date: '2026-12-25', status: 'pending' }),
      ],
      transfers: [
        { id: 't1', fromAccountId: 'a1', toAccountId: 'a2', amount: 20_000, date: '2026-12-06' },
        { id: 't2', fromAccountId: 'a2', toAccountId: 'a1', amount: 5_000, date: '2026-12-07' },
      ],
      balanceAdjustments: [
        { id: 'j1', accountId: 'a1', amount: -1_234, date: '2026-12-09' },
        { id: 'j2', accountId: 'a2', amount: 100, date: '2026-12-09' },
      ],
      invoicePayments: [
        { id: 'p1', cardId: 'c1', accountId: 'a1', invoiceMonth: '2026-11', amount: 40_000, date: '2026-12-12' },
      ],
    };
    // 100.000 + 500.000 − 150.000 − 3.000 − 20.000 + 5.000 − 1.234 − 40.000
    expect(accountBalance(acc('a1', 100_000), ledger)).toBe(390_766);
    // 0 + 20.000 − 5.000 − 8.888(não, é paga em a2) ... a2: entrada de t1, saída de t2, tx 5 (saída paga), ajuste
    expect(accountBalance(acc('a2', 0), ledger)).toBe(20_000 - 5_000 - 8_888 + 100);
  });

  it('walletTotal ignora contas fora da carteira e arquivadas', () => {
    const accounts = [
      acc('a1', 100_000),
      acc('a2', 50_000, { includeInWallet: false }),
      acc('a3', 20_000, { archived: true }),
      acc('a4', 5_000),
    ];
    expect(walletTotal(accounts, empty)).toBe(105_000);
  });
});

describe('accountBalanceAt', () => {
  it('considera só os movimentos até a data pedida', () => {
    const ledger: Ledger = {
      ...empty,
      transactions: [
        tx({ id: '1', kind: 'income', amount: 10_000, date: '2026-12-07' }),
        tx({ id: '2', amount: 5_000, date: '2026-12-09', paymentMethod: 'pix' }),
      ],
    };
    expect(accountBalanceAt(acc('a1', 10_000), ledger, '2026-12-06')).toBe(10_000);
    expect(accountBalanceAt(acc('a1', 10_000), ledger, '2026-12-08')).toBe(20_000);
    expect(accountBalanceAt(acc('a1', 10_000), ledger, '2026-12-09')).toBe(15_000);
  });
});

describe('averageMonthlyExpenses', () => {
  it('recusa quantidade de meses que não seja inteiro positivo (nada de NaN)', () => {
    const data = { transactions: [], cards: [], invoicePayments: [] };
    expect(() => averageMonthlyExpenses('2026-12', 0, data)).toThrow(RangeError);
    expect(() => averageMonthlyExpenses('2026-12', -1, data)).toThrow(RangeError);
    expect(() => averageMonthlyExpenses('2026-12', 1.5, data)).toThrow(RangeError);
    expect(averageMonthlyExpenses('2026-12', 3, data)).toBe(0);
  });
});

describe('monthSummary', () => {
  const data = {
    cards: [card],
    transactions: [
      tx({ id: 'r1', kind: 'income', amount: 800_000, date: '2026-12-05' }),
      tx({ id: 'r2', kind: 'income', amount: 100_000, date: '2026-12-28', status: 'pending' }),
      tx({ id: 'f1', kind: 'fixed', amount: 180_000, date: '2026-12-08' }),
      tx({ id: 'f2', kind: 'fixed', amount: 12_000, date: '2026-12-12', status: 'pending' }),
      tx({ id: 'f3', kind: 'fixed', amount: 7_000, date: '2026-12-02', status: 'pending' }), // atrasada
      tx({ id: 'v1', amount: 30_000, date: '2026-12-03' }),
      tx({ id: 'v2', amount: 10_000, date: '2026-12-20', status: 'pending' }),
      // crédito: não entra direto; entra pela fatura
      tx({ id: 'c1', amount: 60_000, date: '2026-11-10', paymentMethod: 'credit', accountId: undefined, cardId: 'c1' }), // fatura 2026-12, vence 12/12
      tx({ id: 'c2', amount: 25_000, date: '2026-12-03', paymentMethod: 'credit', accountId: undefined, cardId: 'c1' }), // fatura 2026-12
      tx({ id: 'c3', amount: 99_000, date: '2026-12-10', paymentMethod: 'credit', accountId: undefined, cardId: 'c1' }), // fatura 2027-01
      tx({ id: 'c4', amount: 40_000, date: '2026-10-10', paymentMethod: 'credit', accountId: undefined, cardId: 'c1' }), // fatura 2026-11
    ],
    invoicePayments: [
      { id: 'p', cardId: 'c1', accountId: 'a1', invoiceMonth: '2026-11', amount: 40_000, date: '2026-12-12' },
    ],
  };

  it('separa receitas, pago e a pagar, e usa as faturas que vencem no mês', () => {
    const s = monthSummary('2026-12', data, '2026-12-10');
    expect(s.income).toEqual({ received: 800_000, expected: 100_000, total: 900_000 });
    expect(s.fixed).toEqual({ paid: 180_000, toPay: 19_000 });
    expect(s.variable).toEqual({ paid: 30_000, toPay: 10_000 });
    // Fatura 2026-12 (vence 12/12/2026) = 60.000 + 25.000 e não paga
    // Fatura 2026-11 (vence 12/11/2026) cai em novembro, não aqui
    expect(s.invoices).toEqual({ paid: 0, toPay: 85_000 });
    expect(s.expenses).toEqual({ paid: 210_000, toPay: 114_000, total: 324_000 });
    expect(s.balance).toBe(900_000 - 324_000);
    expect(s.overdue).toEqual({ count: 1, amount: 7_000 });
  });

  it('fatura paga conta como paga no mês do vencimento', () => {
    const s = monthSummary('2026-11', data, '2026-12-10');
    expect(s.invoices).toEqual({ paid: 40_000, toPay: 0 });
  });

  it('fatura que fecha no mês e vence no seguinte conta no mês do vencimento', () => {
    const closing25 = { ...card, closingDay: 25, dueDay: 5 };
    const d = {
      cards: [closing25],
      invoicePayments: [],
      transactions: [
        // 10/12 antes do fechamento (25) -> fatura 2026-12, vence 05/01/2027
        tx({
          id: 'x',
          amount: 30_000,
          date: '2026-12-10',
          paymentMethod: 'credit',
          accountId: undefined,
          cardId: 'c1',
        }),
      ],
    };
    expect(monthSummary('2026-12', d, '2026-12-10').invoices).toEqual({ paid: 0, toPay: 0 });
    expect(monthSummary('2027-01', d, '2026-12-10').invoices).toEqual({ paid: 0, toPay: 30_000 });
  });

  it('effectiveStatus marca pendente vencida como atrasada', () => {
    expect(effectiveStatus({ status: 'pending', date: '2026-12-09' }, '2026-12-10')).toBe('overdue');
    expect(effectiveStatus({ status: 'pending', date: '2026-12-10' }, '2026-12-10')).toBe('pending');
    expect(effectiveStatus({ status: 'paid', date: '2026-01-01' }, '2026-12-10')).toBe('paid');
  });
});

describe('monthSummary com mês financeiro (monthStartDay)', () => {
  // Um lançamento variável pago por dia de interesse, valor = número da posição × 1.000
  const dates = [
    '2026-12-04',
    '2026-12-05',
    '2026-12-14',
    '2026-12-15',
    '2026-12-27',
    '2026-12-28',
    '2027-01-04',
    '2027-01-05',
    '2027-01-14',
    '2027-01-15',
    '2027-01-27',
    '2027-01-28',
  ];
  const amountOf = (date: string) => (dates.indexOf(date) + 1) * 1_000;
  const data = {
    cards: [],
    invoicePayments: [],
    transactions: dates.map((date, i) => tx({ id: String(i), amount: amountOf(date), date })),
  };
  const sum = (list: string[]) => list.reduce((acc, d) => acc + amountOf(d), 0);

  it('início no dia 1 é o mês de calendário', () => {
    const dec = dates.filter((d) => d.startsWith('2026-12'));
    expect(monthSummary('2026-12', data, '2026-12-10', 1).variable.paid).toBe(sum(dec));
    expect(monthSummary('2026-12', data, '2026-12-10').variable.paid).toBe(sum(dec));
  });

  it.each([
    [5, ['2026-12-05', '2026-12-14', '2026-12-15', '2026-12-27', '2026-12-28', '2027-01-04']],
    [15, ['2026-12-15', '2026-12-27', '2026-12-28', '2027-01-04', '2027-01-05', '2027-01-14']],
    [28, ['2026-12-28', '2027-01-04', '2027-01-05', '2027-01-14', '2027-01-15', '2027-01-27']],
  ] as const)('início no dia %i: dezembro vai do dia %i a %i do mês seguinte', (startDay, expected) => {
    const s = monthSummary('2026-12', data, '2027-01-10', startDay);
    expect(s.variable.paid).toBe(sum([...expected]));
    expect(s.expenses.total).toBe(sum([...expected]));
  });

  it('os meses financeiros consecutivos não repetem nem perdem lançamento', () => {
    const months = ['2026-11', '2026-12', '2027-01', '2027-02'];
    for (const startDay of [1, 5, 15, 28]) {
      const total = months.reduce((acc, m) => acc + monthSummary(m, data, '2027-01-10', startDay).variable.paid, 0);
      expect(total).toBe(sum(dates));
    }
  });

  it('receitas e atrasadas seguem o mês financeiro', () => {
    const d = {
      cards: [],
      invoicePayments: [],
      transactions: [
        tx({ id: 'i', kind: 'income', amount: 500_000, date: '2026-12-04', status: 'pending' }),
        tx({ id: 'o', amount: 9_000, date: '2026-12-04', status: 'pending' }),
      ],
    };
    const nov = monthSummary('2026-11', d, '2026-12-10', 5);
    expect(nov.income.expected).toBe(500_000);
    expect(nov.overdue).toEqual({ count: 1, amount: 9_000 });
    const dec = monthSummary('2026-12', d, '2026-12-10', 5);
    expect(dec.income.total).toBe(0);
    expect(dec.overdue.count).toBe(0);
  });

  it('a fatura pesa no mês financeiro do vencimento (a identidade da fatura não muda)', () => {
    // Fecha dia 25, vence dia 3: a fatura de dezembro (fecha 25/12) vence em 03/01/2027
    const c = { ...card, closingDay: 25, dueDay: 3 };
    const d = {
      cards: [c],
      invoicePayments: [],
      transactions: [
        tx({
          id: 'x',
          amount: 30_000,
          date: '2026-12-10',
          paymentMethod: 'credit',
          accountId: undefined,
          cardId: 'c1',
        }),
      ],
    };
    expect(monthSummary('2027-01', d, '2026-12-10', 1).invoices.toPay).toBe(30_000);
    expect(monthSummary('2026-12', d, '2026-12-10', 1).invoices.toPay).toBe(0);
    // Com o mês começando no dia 5, 03/01 ainda é dezembro financeiro
    expect(monthSummary('2026-12', d, '2026-12-10', 5).invoices.toPay).toBe(30_000);
    expect(monthSummary('2027-01', d, '2026-12-10', 5).invoices.toPay).toBe(0);
  });
});

describe('sobra prevista', () => {
  it('projectedLeftover = carteira − a pagar', () => {
    expect(projectedLeftover(500_000, { expenses: { paid: 0, toPay: 320_000, total: 320_000 } })).toBe(180_000);
  });

  it('semáforo: verde ≥ 10%, amarelo entre 0 e 10%, vermelho negativa', () => {
    expect(leftoverStatus(100_000, 1_000_000)).toBe('green'); // exatamente 10%
    expect(leftoverStatus(99_999, 1_000_000)).toBe('yellow');
    expect(leftoverStatus(0, 1_000_000)).toBe('yellow');
    expect(leftoverStatus(-1, 1_000_000)).toBe('red');
    expect(leftoverStatus(0, 0)).toBe('green');
  });
});

describe('patrimônio', () => {
  const debt = (over: Partial<Debt>): Debt => ({
    id: 'd',
    name: 'd',
    type: 'loan',
    totalAmount: 0,
    installmentAmount: 50_000,
    installmentsTotal: 10,
    installmentsPaid: 4,
    dueDay: 10,
    categoryId: 'cat',
    ...over,
  });
  const inv = (currentAmount: number, type: Investment['type'] = 'cdb'): Investment => ({
    id: String(currentAmount),
    name: 'inv',
    type,
    institution: 'Banco Aurora',
    investedAmount: currentAmount,
    currentAmount,
    date: '2026-01-01',
    liquidity: 'daily',
  });

  it('debtRemaining', () => {
    expect(debtRemaining(debt({}))).toBe(6 * 50_000);
    expect(debtRemaining(debt({ installmentsPaid: 10 }))).toBe(0);
    expect(debtRemaining(debt({ type: 'recurring' }))).toBe(0);
  });

  it('netWorth = carteira + investimentos − dívidas', () => {
    const result = netWorth({
      ...empty,
      cards: [],
      accounts: [acc('a1', 400_000)],
      investments: [inv(1_000_000), inv(500_000)],
      debts: [debt({})],
    });
    expect(result).toEqual({
      wallet: 400_000,
      investments: 1_500_000,
      debts: 300_000,
      invoices: 0,
      total: 1_600_000,
    });
  });

  describe('fatura em aberto desconta do patrimônio', () => {
    // Cartão fecha dia 5, vence dia 12. Hoje 10/12/2026: a fatura aberta é a 2027-01 (compras de 05/12 em diante).
    const credit = (id: string, amount: number, date: string, extra: Partial<Transaction> = {}): Transaction =>
      tx({
        id,
        amount,
        date,
        paymentMethod: 'credit',
        accountId: undefined,
        cardId: 'c1',
        status: 'pending',
        ...extra,
      });
    const base = { accounts: [acc('a1', 400_000)], investments: [inv(100_000)], debts: [] as Debt[], cards: [card] };
    const today = '2026-12-10';

    it('soma a aberta e as fechadas ainda não pagas', () => {
      const result = netWorth(
        {
          ...base,
          ...empty,
          transactions: [
            credit('a', 30_000, '2026-12-06'), // fatura 2027-01 (aberta)
            credit('b', 20_000, '2026-11-20'), // fatura 2026-12 (fechou em 05/12, vence 12/12, não paga)
            credit('c', 10_000, '2026-10-20'), // fatura 2026-11 (paga)
          ],
          invoicePayments: [
            { id: 'p', cardId: 'c1', accountId: 'a1', invoiceMonth: '2026-11', amount: 10_000, date: '2026-11-12' },
          ],
        },
        today,
      );
      expect(result.invoices).toBe(50_000);
      expect(result.total).toBe(400_000 - 10_000 + 100_000 - 50_000); // a fatura de novembro saiu da conta
    });

    it('parcelas de faturas futuras só entram quando a fatura abre', () => {
      const parcelas = [1, 2, 3].map((n) =>
        credit(`p${n}`, 10_000, '2026-12-06', { installment: { n, total: 3 }, purchaseId: 'x' }),
      );
      const result = netWorth({ ...base, ...empty, transactions: parcelas }, today);
      expect(result.invoices).toBe(10_000); // só a parcela 1 (fatura 2027-01); 2 e 3 estão em 2027-02/03
    });

    it('fatura paga não desconta mais', () => {
      const result = netWorth(
        {
          ...base,
          ...empty,
          transactions: [credit('a', 30_000, '2026-12-06')],
          invoicePayments: [
            { id: 'p', cardId: 'c1', accountId: 'a1', invoiceMonth: '2027-01', amount: 30_000, date: '2026-12-10' },
          ],
        },
        today,
      );
      expect(result.invoices).toBe(0);
    });
  });

  it('reserva de emergência cobre N meses', () => {
    expect(emergencyReserveMonths([inv(1_800_000, 'emergency_reserve'), inv(5_000_000)], 600_000)).toBe(3);
    expect(emergencyReserveMonths([], 0)).toBeNull();
  });
});
