import { describe, expect, it } from 'vitest';

import type { CardUsage, GoalProgress } from '@/services/types';
import type { Card, Goal, Investment } from '@/types/entities';

import {
  buildFoxSignals,
  categoriesAboveAverage,
  deriveFoxState,
  foxSituationTips,
  goalMilestoneSnapshot,
  linkedGoalAchievements,
  type FoxEngineData,
  type FoxSignals,
} from './engine';

/** O Intl põe um espaço não separável depois do "R$". */
const brl = (text: string) => text.replaceAll('R$ ', `R$${String.fromCharCode(160)}`);

const calm: FoxSignals = {
  month: '2026-12',
  isCurrentMonth: true,
  overdue: { count: 0, amount: 0 },
  overdueInvoices: [],
  firstNegativeMonth: null,
  leftover: 230_000,
  leftoverStatus: 'green',
  monthBalance: 0,
  previousMonthBalance: 10_000,
  cards: [{ name: 'Inter', usedRatio: 0.3 }],
  categoriesAboveAverage: [],
  goals: [],
  completedGoal: null,
  newInvestment: null,
  invoiceDueSoon: null,
  reserveMonths: null,
};

describe('deriveFoxState: prioridade alert > worried > sad > celebrate > proud > happy > idle', () => {
  const cases: [string, Partial<FoxSignals>, string][] = [
    ['nada acontecendo', {}, 'idle'],
    ['saldo do mês positivo', { monthBalance: 1 }, 'happy'],
    ['investimento novo', { monthBalance: 1, newInvestment: 'CDB' }, 'proud'],
    ['meta concluída', { newInvestment: 'CDB', completedGoal: 'Viagem' }, 'celebrate'],
    ['reserva de 6 meses', { reserveMonths: 6 }, 'celebrate'],
    ['mês anterior negativo', { completedGoal: 'Viagem', previousMonthBalance: -1 }, 'sad'],
    [
      'meta atrasada',
      { previousMonthBalance: -1, goals: [{ name: 'X', pace: 'behind', remaining: 1, monthlyNeeded: 1 }] },
      'worried',
    ],
    ['cartão acima de 70%', { cards: [{ name: 'Inter', usedRatio: 0.71 }] }, 'worried'],
    ['categoria acima da média', { categoriesAboveAverage: [{ name: 'Lazer', total: 2, average: 1 }] }, 'worried'],
    ['cartão em 70% exatos não preocupa', { cards: [{ name: 'Inter', usedRatio: 0.7 }] }, 'idle'],
    ['conta atrasada', { cards: [{ name: 'Inter', usedRatio: 0.9 }], overdue: { count: 1, amount: 100 } }, 'alert'],
    ['saldo projetado negativo', { firstNegativeMonth: '2027-03' }, 'alert'],
    ['fatura vencida', { overdueInvoices: [{ cardName: 'Nuvem', amount: 100 }] }, 'alert'],
    ['carteira não cobre o mês', { leftover: -1, leftoverStatus: 'red' }, 'alert'],
    ['mês passado, sem sobra prevista', { leftover: null, leftoverStatus: null }, 'idle'],
  ];
  it.each(cases)('%s', (_, patch, expected) => {
    expect(deriveFoxState({ ...calm, ...patch })).toBe(expected);
  });
});

describe('foxSituationTips', () => {
  it('fala da situação real com valores, da mais importante para a menos', () => {
    const tips = foxSituationTips({
      ...calm,
      overdue: { count: 2, amount: 45_000 },
      leftover: 12_000,
      leftoverStatus: 'yellow',
      invoiceDueSoon: { cardName: 'Nubank', amount: 98_000, daysUntil: 1 },
      cards: [
        { name: 'Inter', usedRatio: 0.82 },
        { name: 'Nubank', usedRatio: 0.2 },
      ],
      goals: [{ name: 'Viagem', pace: 'onTrack', remaining: 120_000, monthlyNeeded: 20_000 }],
    });
    expect(tips).toEqual(
      [
        'Tem 2 contas atrasadas somando R$ 450,00. Bora resolver uma de cada vez?',
        'A fatura do Nubank vence amanhã: R$ 980,00.',
        'Hoje estamos apertados: sobram R$ 120,00 até o fim do mês.',
        'Você já usou 82% do limite do Inter.',
        'Bora! Faltam R$ 1.200,00 para a meta Viagem.',
      ].map(brl),
    );
  });

  it('carteira com folga, falta para fechar e mês que não é o atual', () => {
    expect(foxSituationTips(calm)[0]).toBe(brl('Sua carteira cobre as contas do mês com folga de R$ 2.300,00.'));
    expect(foxSituationTips({ ...calm, leftover: -38_000, leftoverStatus: 'red' })[0]).toBe(
      brl('Faltam R$ 380,00 para fechar as contas do mês. Vamos ver juntos o que reorganizar?'),
    );
    expect(foxSituationTips({ ...calm, month: '2027-01', isCurrentMonth: false })[0]).toBe(
      brl('Sua carteira cobre as contas de janeiro de 2027 com folga de R$ 2.300,00.'),
    );
  });

  it('separa contas atrasadas de fatura vencida', () => {
    const tips = foxSituationTips({
      ...calm,
      overdue: { count: 2, amount: 41_890 },
      overdueInvoices: [{ cardName: 'Nuvem Platinum', amount: 117_196 }],
    });
    expect(tips.slice(0, 2)).toEqual(
      [
        'Tem 2 contas atrasadas somando R$ 418,90. Bora resolver uma de cada vez?',
        'A fatura do Nuvem Platinum venceu: R$ 1.171,96.',
      ].map(brl),
    );
  });

  it('mês passado não fala de folga: mostra o realizado', () => {
    const tips = foxSituationTips({
      ...calm,
      month: '2026-06',
      isCurrentMonth: false,
      leftover: null,
      leftoverStatus: null,
      monthBalance: 50_000,
    });
    expect(tips).toEqual([brl('O saldo de junho de 2026 está no azul: R$ 500,00.')]);
  });

  it('nunca passa de 8 frases', () => {
    const many = foxSituationTips({
      ...calm,
      overdue: { count: 1, amount: 1 },
      leftover: -1,
      leftoverStatus: 'red',
      firstNegativeMonth: '2027-02',
      invoiceDueSoon: { cardName: 'A', amount: 1, daysUntil: 0 },
      cards: [
        { name: 'A', usedRatio: 0.9 },
        { name: 'B', usedRatio: 0.8 },
      ],
      categoriesAboveAverage: [{ name: 'Lazer', total: 2, average: 1 }],
      goals: [{ name: 'X', pace: 'behind', remaining: 1, monthlyNeeded: 1 }],
      monthBalance: 1,
    });
    expect(many).toHaveLength(8);
    expect(many[0]).toBe(brl('Tem uma conta atrasada de R$ 0,01. Quanto antes resolver, mais leve fica.'));
  });
});

describe('categoriesAboveAverage', () => {
  it('compara o último mês com a média dos 3 anteriores e ignora médias pequenas', () => {
    expect(
      categoriesAboveAverage([
        { name: 'Lazer', totals: [0, 10_000, 10_000, 10_000, 12_001] },
        { name: 'Mercado', totals: [10_000, 10_000, 10_000, 12_000] },
        { name: 'Café', totals: [1_000, 1_000, 1_000, 9_000] },
        { name: 'Novo', totals: [20_000, 20_000] },
      ]),
    ).toEqual([{ name: 'Lazer', total: 12_001, average: 10_000 }]);
  });
});

describe('buildFoxSignals', () => {
  const card = (id: string, nickname: string): Card => ({
    id,
    nickname,
    bank: 'Banco',
    brand: 'visa',
    last4: '0000',
    limit: 100_000,
    closingDay: 5,
    dueDay: 12,
    texture: 'black',
  });
  const goal = (name: string, status: Goal['status'], deadline: string): Goal => ({
    id: name,
    name,
    targetAmount: 100_000,
    initialAmount: 0,
    deadline,
    createdAt: '2026-01-01',
    kind: 'custom',
    icon: 'Star',
    color: '#000000',
    description: '',
    fundingMode: 'manual',
    milestones: [],
    priority: 1,
    status,
  });
  const progress = (g: Goal, current: number, pace: GoalProgress['pace']): GoalProgress => ({
    goal: g,
    current,
    target: 100_000,
    progress: current / 100_000,
    monthlyNeeded: 10_000,
    pace,
    milestonesReached: [],
  });
  const investment = (name: string, date: string): Investment => ({
    id: name,
    name,
    type: 'emergency_reserve',
    institution: 'Banco',
    investedAmount: 0,
    currentAmount: 300_000,
    date,
    liquidity: 'daily',
  });

  const data: FoxEngineData = {
    today: '2026-12-10',
    month: '2026-12',
    overview: { leftover: 5_000, leftoverStatus: 'yellow', balance: 20_000 },
    cashFlow: [
      { month: '2026-09', balance: 0, expenses: 100_000 },
      { month: '2026-10', balance: 0, expenses: 100_000 },
      { month: '2026-11', balance: -3_000, expenses: 100_000 },
      { month: '2026-12', balance: 20_000, expenses: 10_000 },
    ],
    bills: [
      {
        id: 'b1',
        kind: 'bill',
        description: 'Internet',
        dueDate: '2026-12-01',
        amount: 9_990,
        status: 'overdue',
        daysUntil: -9,
      },
      {
        id: 'f0',
        kind: 'invoice',
        description: 'Fatura Nuvem',
        dueDate: '2026-12-05',
        amount: 117_196,
        status: 'overdue',
        daysUntil: -5,
        cardId: 'c1',
      },
      {
        id: 'f1',
        kind: 'invoice',
        description: 'Fatura Nuvem',
        dueDate: '2026-12-12',
        amount: 50_000,
        status: 'upcoming',
        daysUntil: 2,
        cardId: 'c1',
      },
    ],
    firstNegativeMonth: null,
    cards: [
      {
        card: card('c1', 'Nuvem'),
        used: 80_000,
        available: 20_000,
        usedRatio: 0.8,
        currentInvoiceMonth: '2026-12',
      } satisfies CardUsage,
    ],
    categories: [],
    goals: [
      progress(goal('Viagem', 'active', '2027-06-01'), 40_000, 'behind'),
      // Concluída há mais de 7 dias (último aporte em 05/11): já não comemora, mesmo com prazo longe
      { ...progress(goal('Carro', 'done', '2027-05-01'), 100_000, 'done'), lastContributionDate: '2026-11-05' },
      { ...progress(goal('Notebook', 'done', '2027-01-28'), 100_000, 'done'), lastContributionDate: '2026-12-08' },
      progress(goal('Antiga', 'done', '2026-01-01'), 100_000, 'done'),
    ],
    investments: [
      investment('Futuro', '2026-12-20'),
      investment('Reserva', '2026-12-05'),
      investment('Velho', '2026-01-01'),
    ],
  };

  it('resume os dados nos sinais do motor', () => {
    expect(buildFoxSignals(data)).toEqual({
      month: '2026-12',
      isCurrentMonth: true,
      overdue: { count: 1, amount: 9_990 },
      overdueInvoices: [{ cardName: 'Nuvem', amount: 117_196 }],
      firstNegativeMonth: null,
      leftover: 5_000,
      leftoverStatus: 'yellow',
      monthBalance: 20_000,
      previousMonthBalance: -3_000,
      cards: [{ name: 'Nuvem', usedRatio: 0.8 }],
      categoriesAboveAverage: [],
      goals: [{ name: 'Viagem', pace: 'behind', remaining: 60_000, monthlyNeeded: 10_000, deadlinePassed: false }],
      completedGoal: 'Notebook',
      newInvestment: 'Reserva',
      invoiceDueSoon: { cardName: 'Nuvem', amount: 50_000, daysUntil: 2 },
      // reserva 900.000 / média 100.000
      reserveMonths: 9,
    });
  });
});

describe('marcos de metas vinculadas', () => {
  const linked = (
    id: string,
    fundingMode: Goal['fundingMode'],
    reached: number[],
    pace: GoalProgress['pace'] = 'onTrack',
    status: Goal['status'] = 'active',
  ): GoalProgress => ({
    goal: {
      id,
      name: id,
      targetAmount: 100_000,
      initialAmount: 0,
      deadline: '2027-12-31',
      createdAt: '2026-01-01',
      kind: 'custom',
      icon: 'Star',
      color: '#000000',
      description: '',
      fundingMode,
      milestones: [25, 50, 75, 100],
      priority: 1,
      status,
    },
    current: 0,
    target: 100_000,
    progress: 0,
    monthlyNeeded: 0,
    pace,
    milestonesReached: reached,
  });

  it('na primeira carga só guarda, sem comemorar', () => {
    expect(linkedGoalAchievements(null, [linked('Carro', 'linkedDebt', [25, 50])])).toEqual([]);
  });

  it('reage ao marco novo de meta vinculada à dívida ou a investimentos', () => {
    const before = goalMilestoneSnapshot([
      linked('Carro', 'linkedDebt', [25, 50]),
      linked('Reserva', 'linkedInvestments', []),
    ]);
    const after = [linked('Carro', 'linkedDebt', [25, 50, 75]), linked('Reserva', 'linkedInvestments', [25])];
    expect(linkedGoalAchievements(before, after)).toEqual([
      { name: 'Carro', reached: [75], completed: false },
      { name: 'Reserva', reached: [25], completed: false },
    ]);
  });

  it('conclusão comemora mesmo sem marco de 100%', () => {
    const before = goalMilestoneSnapshot([linked('Carro', 'linkedDebt', [25, 50, 75])]);
    const done = linked('Carro', 'linkedDebt', [25, 50, 75], 'done');
    done.goal.milestones = [25, 50, 75];
    expect(linkedGoalAchievements(before, [done])).toEqual([{ name: 'Carro', reached: [], completed: true }]);
  });

  it('ignora metas manuais/mensais (o aporte já reage), arquivadas e metas que não existiam antes', () => {
    const before = goalMilestoneSnapshot([
      linked('Manual', 'manual', []),
      linked('Velha', 'linkedDebt', [], 'onTrack', 'archived'),
    ]);
    const after = [
      linked('Manual', 'manual', [25]),
      linked('Velha', 'linkedDebt', [25], 'onTrack', 'archived'),
      linked('Importada', 'linkedDebt', [25, 50]),
    ];
    expect(linkedGoalAchievements(before, after)).toEqual([]);
  });

  it('sem mudança, nada a comemorar', () => {
    const goals = [linked('Carro', 'linkedDebt', [25, 50, 75, 100], 'done')];
    expect(linkedGoalAchievements(goalMilestoneSnapshot(goals), goals)).toEqual([]);
  });
});

describe('meta com prazo vencido', () => {
  it('não promete chegar no prazo', () => {
    const tips = foxSituationTips({
      ...calm,
      goals: [{ name: 'Viagem', pace: 'behind', remaining: 50_000, monthlyNeeded: 50_000, deadlinePassed: true }],
    });
    expect(tips.some((t) => t.includes('O prazo da meta Viagem passou'))).toBe(true);
    expect(tips.some((t) => t.includes('ainda chega no prazo'))).toBe(false);
  });
});
