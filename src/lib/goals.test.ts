import { describe, expect, it } from 'vitest';

import type { Debt, Goal, GoalContribution, Investment } from '@/types/entities';

import {
  goalCurrentAmount,
  goalProgress,
  goalStatus,
  goalTargetAmount,
  milestonesReached,
  monthlyNeeded,
  newlyReachedMilestones,
} from './goals';

const baseGoal: Goal = {
  id: 'g1',
  name: 'Meta',
  targetAmount: 120_000,
  initialAmount: 20_000,
  deadline: '2027-06-30',
  createdAt: '2026-06-30',
  kind: 'custom',
  icon: 'Target',
  color: '#FF5722',
  description: '',
  fundingMode: 'manual',
  milestones: [25, 50, 75, 100],
  priority: 1,
  status: 'active',
};

const contributions: GoalContribution[] = [
  { id: 'c1', goalId: 'g1', amount: 10_000, date: '2026-07-01' },
  { id: 'c2', goalId: 'g1', amount: 5_000, date: '2026-08-01' },
  { id: 'c3', goalId: 'other', amount: 99_999, date: '2026-08-01' },
];

const investments: Investment[] = [
  {
    id: 'i1',
    name: 'A',
    type: 'cdb',
    institution: 'Banco Aurora',
    investedAmount: 1,
    currentAmount: 30_000,
    date: '2026-01-01',
    liquidity: 'daily',
  },
  {
    id: 'i2',
    name: 'B',
    type: 'cdb',
    institution: 'Banco Aurora',
    investedAmount: 1,
    currentAmount: 12_345,
    date: '2026-01-01',
    liquidity: 'daily',
  },
  {
    id: 'i3',
    name: 'C',
    type: 'cdb',
    institution: 'Banco Aurora',
    investedAmount: 1,
    currentAmount: 777,
    date: '2026-01-01',
    liquidity: 'daily',
  },
];

const debt: Debt = {
  id: 'd1',
  name: 'Financiamento',
  type: 'loan',
  totalAmount: 48 * 90_000,
  installmentAmount: 90_000,
  installmentsTotal: 48,
  installmentsPaid: 30,
  dueDay: 10,
  categoryId: 'cat',
};

const ctx = { contributions, investments, debts: [debt] };

describe('goalCurrentAmount', () => {
  it('manual e monthly: inicial + aportes da própria meta', () => {
    expect(goalCurrentAmount(baseGoal, ctx)).toBe(35_000);
    expect(goalCurrentAmount({ ...baseGoal, fundingMode: 'monthly' }, ctx)).toBe(35_000);
  });

  it('linkedInvestments: soma o valor atual dos investimentos vinculados', () => {
    const goal = { ...baseGoal, fundingMode: 'linkedInvestments' as const, linkedInvestmentIds: ['i1', 'i2'] };
    expect(goalCurrentAmount(goal, ctx)).toBe(42_345);
  });

  it('linkedInvestments sem vínculo válido é zero', () => {
    const goal = { ...baseGoal, fundingMode: 'linkedInvestments' as const, linkedInvestmentIds: ['nao-existe'] };
    expect(goalCurrentAmount(goal, ctx)).toBe(0);
  });

  it('linkedDebt: alvo e atual saem das parcelas da dívida', () => {
    const goal = { ...baseGoal, fundingMode: 'linkedDebt' as const, linkedDebtId: 'd1', targetAmount: 1 };
    expect(goalTargetAmount(goal, [debt])).toBe(48 * 90_000);
    expect(goalCurrentAmount(goal, ctx)).toBe(30 * 90_000);
    expect(goalTargetAmount(baseGoal, [debt])).toBe(120_000);
  });

  it('linkedDebt apontando para dívida inexistente não quebra', () => {
    const goal = { ...baseGoal, fundingMode: 'linkedDebt' as const, linkedDebtId: 'x' };
    expect(goalCurrentAmount(goal, ctx)).toBe(0);
    expect(goalTargetAmount(goal, [])).toBe(120_000);
  });
});

describe('monthlyNeeded', () => {
  it('arredonda para cima e divide pelos meses de calendário até o prazo', () => {
    // faltam 100.000; de dez/26 a jun/27 são 6 meses -> 16.666,67 -> 16.667
    expect(monthlyNeeded(baseGoal, 20_000, 120_000, '2026-12-10')).toBe(16_667);
  });

  it('prazo no mês atual conta 1 mês (guardar tudo agora)', () => {
    const goal = { ...baseGoal, deadline: '2026-12-31' };
    expect(monthlyNeeded(goal, 20_000, 120_000, '2026-12-10')).toBe(100_000);
  });

  it('prazo já vencido também conta 1 mês', () => {
    const goal = { ...baseGoal, deadline: '2026-01-15' };
    expect(monthlyNeeded(goal, 20_000, 120_000, '2026-12-10')).toBe(100_000);
  });

  it('prazo no dia 1 do mês seguinte conta 1 mês de calendário', () => {
    const goal = { ...baseGoal, deadline: '2027-01-01' };
    expect(monthlyNeeded(goal, 0, 50_000, '2026-12-31')).toBe(50_000);
  });

  it('meta já cumprida pede zero', () => {
    expect(monthlyNeeded(baseGoal, 130_000, 120_000, '2026-12-10')).toBe(0);
  });
});

describe('goalStatus', () => {
  // criada 30/06/2026, prazo 30/06/2027; em 30/12/2026 passaram ~50% do tempo
  const today = '2026-12-30';

  it('concluída quando atual >= alvo', () => {
    expect(goalStatus(baseGoal, 120_000, 120_000, today)).toBe('done');
    expect(goalStatus(baseGoal, 150_000, 120_000, today)).toBe('done');
  });

  it('atrasada quando < 95% do esperado', () => {
    expect(goalStatus(baseGoal, 30_000, 120_000, today)).toBe('behind');
  });

  it('adiantada quando > 105% do esperado', () => {
    expect(goalStatus(baseGoal, 90_000, 120_000, today)).toBe('ahead');
  });

  it('no ritmo perto do esperado', () => {
    // esperado = 20.000 (já guardado na criação) + 183/365 de 100.000 ≈ 70.137; 70.000 está dentro da faixa
    expect(goalStatus(baseGoal, 70_000, 120_000, today)).toBe('onTrack');
    // sem contar o valor inicial, 60.000 parecia no ritmo; com ele, está atrás
    expect(goalStatus(baseGoal, 60_000, 120_000, today)).toBe('behind');
  });

  it('as bordas de 95% e 105% contam como no ritmo', () => {
    // criada dia 0, prazo dia 100, hoje dia 50, alvo 100.000: esperado 50.000
    const goal = { createdAt: '2026-01-01', deadline: '2026-04-11', initialAmount: 0 }; // 100 dias
    expect(goalStatus(goal, 47_500, 100_000, '2026-02-20')).toBe('onTrack'); // 95%
    expect(goalStatus(goal, 47_499, 100_000, '2026-02-20')).toBe('behind');
    expect(goalStatus(goal, 52_500, 100_000, '2026-02-20')).toBe('onTrack'); // 105%
    expect(goalStatus(goal, 52_501, 100_000, '2026-02-20')).toBe('ahead');
  });

  it('prazo no mês atual e longe do alvo está atrasada', () => {
    const goal = { createdAt: '2026-06-01', deadline: '2026-12-31', initialAmount: 0 };
    expect(goalStatus(goal, 10_000, 100_000, '2026-12-10')).toBe('behind');
  });

  it('depois do prazo, sem cumprir, está atrasada', () => {
    const goal = { createdAt: '2026-01-01', deadline: '2026-06-01', initialAmount: 0 };
    expect(goalStatus(goal, 90_000, 100_000, '2026-12-10')).toBe('behind');
  });

  it('antes da criação ou no dia da criação não quebra', () => {
    // no dia da criação o atual é o valor inicial
    expect(goalStatus(baseGoal, 20_000, 120_000, '2026-06-30')).toBe('onTrack');
    expect(goalStatus(baseGoal, 20_000, 120_000, '2026-05-01')).toBe('onTrack');
  });

  it('meta vinculada a dívida: progresso = parcelas pagas', () => {
    const goal = { createdAt: '2025-12-10', deadline: '2029-12-10', initialAmount: 0 }; // 4 anos; hoje ~ 1 ano
    // pagou 30 de 48 (62%) com ~25% do tempo -> adiantada
    expect(goalStatus(goal, 30 * 90_000, 48 * 90_000, '2026-12-10')).toBe('ahead');
    // pagou 10 de 48 (21%) com ~25% do tempo -> no ritmo ou atrasada (21/25 = 83% < 95%)
    expect(goalStatus(goal, 10 * 90_000, 48 * 90_000, '2026-12-10')).toBe('behind');
  });

  it('meta vinculada parte do valor do vínculo na criação', () => {
    // Reserva do seed: R$ 18.000 já aplicados na criação, alvo R$ 36.000, 254 de 758 dias.
    const reserve = { createdAt: '2026-04-01', deadline: '2028-04-28', initialAmount: 1_800_000 };
    expect(goalStatus(reserve, 1_924_050, 3_600_000, '2026-12-11')).toBe('behind');
    // Carro: 22 parcelas pagas antes da criação, 35 agora, tudo em dia.
    const car = { createdAt: '2025-12-01', deadline: '2028-01-10', initialAmount: 22 * 89_000 };
    expect(goalStatus(car, 35 * 89_000, 48 * 89_000, '2026-12-11')).toBe('onTrack');
  });

  it('meta vinculada criada hoje está no ritmo, não adiantada', () => {
    const goal = { createdAt: '2026-12-11', deadline: '2028-12-11', initialAmount: 1_924_050 };
    expect(goalStatus(goal, 1_924_050, 3_600_000, '2026-12-11')).toBe('onTrack');
  });

  it('prazo igual à criação: já é para estar pronta', () => {
    const goal = { createdAt: '2026-12-10', deadline: '2026-12-10', initialAmount: 0 };
    expect(goalStatus(goal, 50, 100, '2026-12-10')).toBe('behind');
  });
});

describe('marcos e progresso', () => {
  it('goalProgress limita entre 0 e 1', () => {
    expect(goalProgress(50, 100)).toBe(0.5);
    expect(goalProgress(150, 100)).toBe(1);
    expect(goalProgress(-5, 100)).toBe(0);
    expect(goalProgress(10, 0)).toBe(1);
  });

  it('milestonesReached', () => {
    expect(milestonesReached([25, 50, 75, 100], 24_999, 100_000)).toEqual([]);
    expect(milestonesReached([25, 50, 75, 100], 25_000, 100_000)).toEqual([25]);
    expect(milestonesReached([75, 25, 50, 100], 80_000, 100_000)).toEqual([25, 50, 75]);
    expect(milestonesReached([25, 100], 100_000, 100_000)).toEqual([25, 100]);
  });

  it('newlyReachedMilestones devolve só os marcos cruzados agora', () => {
    expect(newlyReachedMilestones([25, 50, 75, 100], 20_000, 55_000, 100_000)).toEqual([25, 50]);
    expect(newlyReachedMilestones([25, 50, 75, 100], 55_000, 60_000, 100_000)).toEqual([]);
  });
});
