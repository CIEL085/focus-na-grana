import { describe, expect, it } from 'vitest';

import type { Investment } from '@/types/entities';

import {
  allocationByType,
  emptyInvestmentForm,
  evolutionSeries,
  formatPercent,
  investmentToFormValues,
  portfolioTotals,
  reservePhrase,
  returnOf,
  roundReserveMonths,
  validateInvestmentForm,
} from './investments-view';

const inv = (over: Partial<Investment>): Investment => ({
  id: over.id ?? 'i',
  name: 'CDB Aurora',
  type: 'cdb',
  institution: 'Banco Aurora',
  investedAmount: 100_000,
  currentAmount: 110_000,
  date: '2026-01-10',
  liquidity: 'daily',
  ...over,
});

describe('rentabilidade e carteira', () => {
  it('rendimento em R$ e %', () => {
    expect(returnOf(100_000, 105_000)).toEqual({ invested: 100_000, current: 105_000, gain: 5_000, gainRatio: 0.05 });
    expect(returnOf(0, 500).gainRatio).toBeNull();
    expect(formatPercent(0.053)).toBe('+5,3%');
    expect(formatPercent(-0.02)).toBe('−2,0%');
    expect(formatPercent(null)).toBe('—');
    expect(portfolioTotals([inv({}), inv({ investedAmount: 50_000, currentAmount: 40_000 })])).toMatchObject({
      invested: 150_000,
      current: 150_000,
      gain: 0,
    });
  });

  it('distribuição por tipo pelo valor atual', () => {
    const slices = allocationByType([
      inv({ type: 'cdb', currentAmount: 100 }),
      inv({ type: 'stocks', currentAmount: 300 }),
      inv({ type: 'cdb', currentAmount: 100 }),
      inv({ type: 'crypto', currentAmount: 0 }),
    ]);
    expect(slices.map((s) => [s.type, s.total, s.share])).toEqual([
      ['stocks', 300, 0.6],
      ['cdb', 200, 0.4],
    ]);
    expect(slices[0]?.color).toBe('var(--brand-200)');
  });

  it('evolução sem histórico: aplicado acumulado e valor atual só hoje', () => {
    const series = evolutionSeries(
      [inv({ date: '2026-03-01', investedAmount: 200 }), inv({ date: '2026-01-01', investedAmount: 100 })].map((i) => ({
        ...i,
        currentAmount: i.investedAmount + 50,
      })),
      '2026-06-15',
    );
    expect(series).toEqual([
      { date: '2026-01-01', invested: 100 },
      { date: '2026-03-01', invested: 300, current: 300 },
      { date: '2026-06-15', invested: 300, current: 400 },
    ]);
    expect(evolutionSeries([], '2026-06-15')).toEqual([]);
    expect(evolutionSeries([inv({ date: '2026-06-15' })], '2026-06-15')).toEqual([
      { date: '2026-06-15', invested: 100_000, current: 110_000 },
    ]);
  });
});

describe('reserva de emergência', () => {
  it('frase educativa conforme os meses cobertos', () => {
    expect(reservePhrase(null).tone).toBe('info');
    expect(reservePhrase(0).text).toContain('3 a 6 meses');
    expect(reservePhrase(1)).toMatchObject({ tone: 'warning' });
    expect(reservePhrase(1).text).toContain('1 mês de despesas');
    expect(reservePhrase(4.25).text).toContain('4,3 meses');
    expect(reservePhrase(7)).toMatchObject({ tone: 'success' });
  });

  it('a frase usa o mesmo número arredondado que mostra', () => {
    expect(reservePhrase(5.96)).toMatchObject({ tone: 'success' });
    expect(reservePhrase(5.96).text).toContain('6 meses');
    expect(reservePhrase(2.97).text).not.toContain('Chegar a 3 meses');
    expect(reservePhrase(0.03).text).toContain('0,1 meses');
    expect(roundReserveMonths(0.03)).toBe(0.1);
    expect(roundReserveMonths(0)).toBe(0);
    expect(roundReserveMonths(4.25)).toBe(4.3);
  });
});

describe('formulário de investimento', () => {
  it('converte reais em centavos e usa o aplicado como atual quando vazio', () => {
    const values = {
      ...emptyInvestmentForm('2026-05-01'),
      name: 'Tesouro',
      institution: 'Corretora X',
      investedAmount: '1.000,00',
    };
    expect(validateInvestmentForm(values)).toEqual({
      ok: true,
      input: {
        name: 'Tesouro',
        type: 'cdb',
        institution: 'Corretora X',
        investedAmount: 100_000,
        currentAmount: 100_000,
        date: '2026-05-01',
        maturity: undefined,
        liquidity: 'daily',
        goal: '',
      },
    });
  });

  it('aponta valor inválido, vencimento antes da aplicação e nome vazio', () => {
    const result = validateInvestmentForm({
      ...emptyInvestmentForm('2026-05-01'),
      investedAmount: 'abc',
      maturity: '2026-04-01',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(['institution', 'investedAmount', 'maturity', 'name']);
  });

  it('ida e volta da edição', () => {
    const i = inv({ maturity: '2028-01-10', goal: 'Aposentadoria' });
    const back = validateInvestmentForm(investmentToFormValues(i));
    expect(back).toMatchObject({
      ok: true,
      input: { investedAmount: 100_000, currentAmount: 110_000, maturity: '2028-01-10', goal: 'Aposentadoria' },
    });
  });
});
