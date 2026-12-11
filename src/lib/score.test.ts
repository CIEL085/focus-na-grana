import { describe, expect, it } from 'vitest';

import { healthScore, type ScoreInput } from './score';

const base: ScoreInput = {
  monthIncome: 1_000_000,
  monthBalance: 100_000,
  cardsUsed: 300_000,
  cardsLimit: 1_000_000,
  reserveMonths: 3,
  overdueCount: 1,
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
    expect(result.factors.find((f) => f.id === 'leftover')?.message).toBe('Sobram 10% das receitas do mês.');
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
      goalPaces: ['behind'],
    };
    expect(points(input)).toEqual({ leftover: 0, cards: 0, reserve: 0, overdue: 0, goals: 0 });
    const result = healthScore(input);
    expect(result.score).toBe(0);
    expect(result.level).toBe('care');
    expect(result.factors[0]?.message).toBe('As despesas passaram as receitas em R$ 800,00.');
  });

  it('cartões: interpola entre 30% e 90%; sem metas vale metade', () => {
    expect(points({ ...base, cardsUsed: 600_000, goalPaces: [] })).toMatchObject({ cards: 10, goals: 5 });
  });
});
