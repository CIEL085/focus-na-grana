import { describe, expect, it } from 'vitest';

import type { UpcomingBill } from '@/lib/projection';
import type { CardUsage, CategorySpendingReport, GoalProgress } from '@/services/types';
import type { Card, Goal } from '@/types/entities';

import {
  activeCategory,
  comparisonRatios,
  donutSlices,
  filterBills,
  flowRows,
  flowSummary,
  priorityGoals,
  scoreInputFrom,
  walletPhrase,
} from './dashboard-view';

const nbsp = (text: string) => text.replaceAll('R$ ', `R$${String.fromCharCode(160)}`);

describe('dashboard-view', () => {
  it('frase do Fox no painel: folga ou quanto falta', () => {
    expect(walletPhrase(230_000, 0)).toBe(nbsp('Sua carteira cobre suas contas do mês com folga de R$ 2.300,00.'));
    expect(walletPhrase(-38_000, 0)).toBe(
      nbsp('Faltam R$ 380,00 para fechar o mês. Bora olhar juntos o que dá para ajustar?'),
    );
  });

  it('mês sem sobra prevista (passado): a frase fala do realizado, não de folga', () => {
    expect(walletPhrase(null, 50_000)).toBe(
      nbsp('Aqui não há sobra a prever: o saldo do mês (receitas menos despesas) é de R$ 500,00.'),
    );
    expect(walletPhrase(null, -20_000)).toBe(nbsp('As despesas do mês passaram as receitas em R$ 200,00.'));
  });

  it('barras da comparação são relativas à maior', () => {
    expect(comparisonRatios(200, 50)).toEqual({ wallet: 1, toPay: 0.25 });
    expect(comparisonRatios(-10, 40)).toEqual({ wallet: 0, toPay: 1 });
    expect(comparisonRatios(0, 0)).toEqual({ wallet: 0, toPay: 0 });
  });

  const report: CategorySpendingReport = {
    months: ['2026-11', '2026-12'],
    categories: [
      { categoryId: 'a', name: 'Lazer', color: '#EC4899', totals: [10, 30] },
      { categoryId: 'b', name: 'Mercado', color: '#F59E0B', totals: [50, 60] },
      { categoryId: 'c', name: 'Outros', color: '#94A3B8', totals: [5, 0] },
    ],
  };

  it('rosca: só categorias com despesa no mês, maior primeiro', () => {
    expect(donutSlices(report).map((s) => [s.categoryId, s.total])).toEqual([
      ['b', 60],
      ['a', 30],
    ]);
  });

  const points = [
    { month: '2026-11', income: 1_000, expenses: 800, balance: 200 },
    { month: '2026-12', income: 1_000, expenses: 1_200, balance: -200 },
  ];

  it('fluxo: com filtro mostra só as despesas da categoria', () => {
    expect(flowRows(points, null)[1]).toMatchObject({ income: 1_000, expenses: 1_200, balance: -200 });
    const lazer = report.categories[0] ?? null;
    expect(flowRows(points, lazer).map((r) => [r.income, r.expenses, r.balance])).toEqual([
      [0, 10, 0],
      [0, 30, 0],
    ]);
  });

  it('resumo em texto do fluxo', () => {
    expect(flowSummary(flowRows(points, null), null)).toBe(
      nbsp('Em 2 meses, receitas médias de R$ 10,00 e despesas médias de R$ 10,00. 1 de 2 meses fecharam no azul.'),
    );
    expect(flowSummary(flowRows(points, report.categories[0] ?? null), 'Lazer')).toBe(
      nbsp('Lazer: média de R$ 0,20 por mês; o maior foi dez/26 (R$ 0,30).'),
    );
  });

  const bill = (id: string, kind: UpcomingBill['kind'], categoryId?: string): UpcomingBill => ({
    id,
    kind,
    description: id,
    dueDate: '2026-12-12',
    amount: 100,
    status: 'upcoming',
    daysUntil: 2,
    categoryId,
  });

  it('vencimentos filtrados por categoria deixam as faturas de fora', () => {
    const bills = [bill('luz', 'bill', 'moradia'), bill('fatura', 'invoice'), bill('cinema', 'bill', 'lazer')];
    expect(filterBills(bills, null)).toHaveLength(3);
    expect(filterBills(bills, 'moradia').map((b) => b.id)).toEqual(['luz']);
  });

  const goal = (id: string, status: Goal['status']): GoalProgress => ({
    goal: {
      id,
      name: id,
      targetAmount: 100,
      initialAmount: 0,
      deadline: '2027-12-01',
      createdAt: '2026-01-01',
      kind: 'custom',
      icon: 'Star',
      color: '#000000',
      description: '',
      fundingMode: 'manual',
      milestones: [],
      priority: 1,
      status,
    },
    current: 50,
    target: 100,
    progress: 0.5,
    monthlyNeeded: 5,
    pace: status === 'done' ? 'done' : 'behind',
    milestonesReached: [],
  });

  it('filtro de categoria que sumiu do período não filtra nada (sem filtro invisível)', () => {
    expect(activeCategory(report, 'a')?.name).toBe('Lazer');
    expect(activeCategory(report, 'sumiu')).toBeNull();
    expect(activeCategory(undefined, 'a')).toBeNull();
    const bills = [bill('luz', 'bill', 'moradia'), bill('fatura', 'invoice')];
    expect(filterBills(bills, activeCategory(report, 'sumiu')?.categoryId ?? null)).toHaveLength(2);
  });

  it('metas prioritárias: as 3 primeiras ativas', () => {
    const list = [
      goal('a', 'active'),
      goal('b', 'done'),
      goal('c', 'active'),
      goal('d', 'paused'),
      goal('e', 'active'),
      goal('f', 'active'),
    ];
    expect(priorityGoals(list).map((g) => g.goal.id)).toEqual(['a', 'c', 'e']);
  });

  it('monta a entrada do score', () => {
    const card = { id: 'c', limit: 1_000 } as Card;
    const usage: CardUsage[] = [
      { card, used: 300, available: 700, usedRatio: 0.3, currentInvoiceMonth: '2026-12' },
      { card, used: -50, available: 1_050, usedRatio: 0, currentInvoiceMonth: '2026-12' },
    ];
    expect(
      scoreInputFrom({
        overview: { income: { received: 0, expected: 0, total: 900 }, balance: 100, leftover: -5 },
        cards: usage,
        cashFlow: [
          { month: '2026-09', expenses: 300, balance: 0 },
          { month: '2026-10', expenses: 300, balance: 0 },
          { month: '2026-11', expenses: 300, balance: 0 },
          { month: '2026-12', expenses: 10, balance: 0 },
        ],
        investments: [
          {
            id: 'r',
            name: 'Reserva',
            type: 'emergency_reserve',
            institution: 'x',
            investedAmount: 0,
            currentAmount: 900,
            date: '2026-01-01',
            liquidity: 'daily',
          },
        ],
        goals: [goal('a', 'active'), goal('b', 'done')],
        bills: [
          { ...bill('x', 'bill'), status: 'overdue' },
          bill('y', 'bill'),
          { ...bill('z', 'invoice'), status: 'overdue' },
        ],
      }),
    ).toEqual({
      monthIncome: 900,
      monthBalance: 100,
      cardsUsed: 300,
      cardsLimit: 2_000,
      reserveMonths: 3,
      overdueCount: 1,
      overdueInvoices: 1,
      monthLeftover: -5,
      goalPaces: ['behind'],
    });
  });
});
