import { describe, expect, it } from 'vitest';

import { healthScore, type ScoreInput } from './score';

const base: ScoreInput = {
  monthIncome: 1_000_000,
  monthBalance: 100_000,
  cardsUsed: 300_000,
  cardsLimit: 1_000_000,
  reserveMonths: 3,
  overdueCount: 1,
  overdueInvoices: 0,
  monthLeftover: 50_000,
  goalPaces: ['onTrack', 'behind', 'done', 'ahead'],
};

const points = (input: ScoreInput) => Object.fromEntries(healthScore(input).factors.map((f) => [f.id, f.points]));

describe('healthScore', () => {
  it('soma os fatores e explica cada um', () => {
    const result = healthScore(base);
    // sobra 10% → 15/30; cartões 30% → 20/20; reserva 3 meses → 12,5 → 13/25; 1 atrasada → 7/15; 3 de 4 metas → 8/10
    expect(points(base)).toEqual({ leftover: 15, cards: 20, reserve: 13, overdue: 7, goals: 8 });
    expect(result.score).toBe(63);
    expect(result.level).toBe('good');
    const leftover = result.factors.find((f) => f.id === 'leftover');
    expect(leftover?.label).toBe('Saldo do mês');
    expect(leftover?.message).toBe('O saldo do mês é 10% das receitas.');
    expect(result.factors.find((f) => f.id === 'reserve')?.message).toBe(
      'A reserva cobre 3 meses de despesas (o alvo comum é 6).',
    );
    expect(result.factors.reduce((sum, f) => sum + f.max, 0)).toBe(100);
  });

  it('dá a nota máxima com tudo em ordem', () => {
    const result = healthScore({
      monthIncome: 1_000_000,
      monthBalance: 250_000,
      cardsUsed: 0,
      cardsLimit: 0,
      reserveMonths: 8,
      overdueCount: 0,
      overdueInvoices: 0,
      monthLeftover: null,
      goalPaces: ['onTrack'],
    });
    expect(result.score).toBe(100);
    expect(result.levelLabel).toBe('Ótima');
  });

  it('zera o que está no limite e nunca passa dos extremos', () => {
    const input: ScoreInput = {
      monthIncome: 500_000,
      monthBalance: -80_000,
      cardsUsed: 950_000,
      cardsLimit: 1_000_000,
      reserveMonths: null,
      overdueCount: 3,
      overdueInvoices: 0,
      monthLeftover: null,
      goalPaces: ['behind'],
    };
    expect(points(input)).toEqual({ leftover: 0, cards: 0, reserve: 0, overdue: 0, goals: 0 });
    const result = healthScore(input);
    expect(result.score).toBe(0);
    expect(result.level).toBe('care');
    expect(result.factors[0]?.message).toBe('As despesas passaram as receitas em R$ 800,00.');
  });

  it('saldo do mês não dá nota quando a carteira não cobre as contas do mês', () => {
    const result = healthScore({ ...base, monthBalance: 500_000, monthLeftover: -1 });
    expect(points({ ...base, monthBalance: 500_000, monthLeftover: -1 })).toMatchObject({ leftover: 0 });
    expect(result.factors[0]?.message).toBe('A carteira não cobre as contas do mês.');
  });

  it('contas em dia: fatura vencida pesa à parte, com o nome certo', () => {
    const factor = (input: ScoreInput) => healthScore(input).factors.find((f) => f.id === 'overdue');
    expect(factor({ ...base, overdueCount: 0, overdueInvoices: 1 })).toMatchObject({
      label: 'Contas e faturas em dia',
      points: 7,
      message: 'Uma fatura vencida.',
    });
    expect(factor({ ...base, overdueCount: 2, overdueInvoices: 1 })).toMatchObject({
      points: 0,
      message: '2 contas atrasadas e 1 fatura vencida.',
    });
    expect(factor({ ...base, overdueCount: 1, overdueInvoices: 0 })?.message).toBe('Uma conta atrasada.');
    expect(factor({ ...base, overdueCount: 0, overdueInvoices: 0 })?.message).toBe('Nenhuma conta atrasada.');
  });

  it('cartões: interpola entre 30% e 90%; sem metas vale metade', () => {
    expect(points({ ...base, cardsUsed: 600_000, goalPaces: [] })).toMatchObject({ cards: 10, goals: 5 });
  });
});
