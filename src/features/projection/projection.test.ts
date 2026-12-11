import { describe, expect, it } from 'vitest';

import type { ProjectionResult } from '@/lib/projection';

import {
  chartSummary,
  compareProjections,
  EMPTY_SCENARIO,
  forecastGoals,
  goalForecastText,
  isScenarioEmpty,
  projectionAlerts,
  toProjectionScenario,
} from './projection-view';

const nbsp = (text: string) => text.replaceAll('R$ ', `R$${String.fromCharCode(160)}`);

const result = (balances: number[], start = 2026): ProjectionResult => {
  const points = balances.map((balance, i) => ({
    month: `${start}-${String(i + 1).padStart(2, '0')}`,
    income: 0,
    expenses: 0,
    balance,
  }));
  return { points, firstNegativeMonth: points.find((p) => p.balance < 0)?.month ?? null };
};

type G = Parameters<typeof forecastGoals>[0][number];
const goal = (over: Partial<G['goal']> & { current?: number; target?: number; lastContributionDate?: string }): G => {
  const { current = 0, target = 1000, ...g } = over;
  return {
    current,
    target,
    goal: {
      id: g.id ?? 'g',
      name: g.name ?? 'Viagem',
      color: '#123456',
      deadline: g.deadline ?? '2026-12-31',
      priority: g.priority ?? 1,
      status: g.status ?? 'active',
      fundingMode: g.fundingMode ?? 'manual',
      monthlyContribution: g.monthlyContribution,
    },
    ...(over.lastContributionDate !== undefined && { lastContributionDate: over.lastContributionDate }),
  };
};

describe('cenário do simulador', () => {
  it('vazio vira undefined e reais viram centavos', () => {
    expect(isScenarioEmpty(EMPTY_SCENARIO)).toBe(true);
    expect(toProjectionScenario({ ...EMPTY_SCENARIO, categoryId: 'lazer' })).toBeUndefined();
    expect(
      toProjectionScenario({ categoryId: 'lazer', cutPercent: 20, extraIncome: 500, extraContribution: 0 }),
    ).toEqual({ cortePorCategoria: { lazer: 20 }, rendaExtraMensal: 50_000 });
    expect(toProjectionScenario({ ...EMPTY_SCENARIO, cutPercent: 30, extraContribution: 300 })).toEqual({
      aporteExtraMensal: 30_000,
    });
  });
});

describe('comparativo e alertas', () => {
  it('saldo final, menor saldo e diferença', () => {
    const c = compareProjections(result([100, -50, 20]), result([200, 50, 300]));
    expect(c.current).toEqual({ final: 20, min: -50, minMonth: '2026-02' });
    expect(c.simulated).toEqual({ final: 300, min: 50, minMonth: '2026-02' });
    expect(c.difference).toBe(280);
  });

  it('alerta o mês negativo e o efeito do cenário', () => {
    const now = result([100, -50]);
    expect(projectionAlerts(now, null, '6 meses').map((a) => a.text)).toEqual([
      'Em fevereiro de 2026 o saldo fica negativo se tudo seguir como está. Dá tempo de ajustar.',
    ]);
    expect(projectionAlerts(now, result([100, 10]), '6 meses')[1]).toEqual({
      tone: 'success',
      text: 'Com esse cenário o saldo não fica negativo no período.',
    });
    expect(projectionAlerts(result([10, 20]), result([-1, 5]), '6 meses')).toEqual([
      { tone: 'success', text: 'Seu saldo fica positivo nos próximos 6 meses. Bom sinal!' },
      { tone: 'danger', text: 'Com esse cenário o saldo fica negativo em janeiro de 2026.' },
    ]);
    expect(projectionAlerts(result([-1, -2, -3]), result([1, 2, -3]), '6 meses')[1]?.tone).toBe('info');
  });

  it('resumo textual do gráfico', () => {
    const rows = [
      { month: '2026-01', current: 10_000, simulated: 10_000 },
      { month: '2026-02', current: 5_000, simulated: 8_000 },
    ];
    expect(chartSummary(rows, true)).toBe(
      nbsp(
        'De janeiro de 2026 a fevereiro de 2026, o saldo previsto vai de R$ 100,00 para R$ 50,00. No cenário simulado, termina em R$ 80,00.',
      ),
    );
    expect(chartSummary([], false)).toBe('Sem meses para projetar.');
  });
});

describe('metas no cenário', () => {
  it('aporte mensal previsto da meta até o prazo', () => {
    const [f] = forecastGoals(
      [goal({ fundingMode: 'monthly', monthlyContribution: 250, target: 1000, deadline: '2026-06-30' })],
      '2026-01',
      0,
    );
    expect(f).toMatchObject({ kind: 'reach', month: '2026-04', onTime: true });
  });

  it('aporte extra vai para a mais prioritária e o que sobra passa para a próxima', () => {
    const forecasts = forecastGoals(
      [
        goal({ id: 'b', name: 'Carro', priority: 2, target: 1000 }),
        goal({ id: 'a', name: 'Viagem', priority: 1, current: 900, target: 1000, deadline: '2026-01-31' }),
      ],
      '2026-01',
      300,
    );
    expect(forecasts).toEqual([
      { goalId: 'a', name: 'Viagem', color: '#123456', kind: 'reach', month: '2026-01', onTime: true },
      // 200 em jan + 300 em fev, mar, abr = 1100 ≥ 1000 → abril; prazo dez/2026
      { goalId: 'b', name: 'Carro', color: '#123456', kind: 'reach', month: '2026-04', onTime: true },
    ]);
  });

  it('concluída, dívida, sem aporte e fora das ativas', () => {
    const forecasts = forecastGoals(
      [
        goal({ id: 'done', current: 1000 }),
        goal({ id: 'debt', fundingMode: 'linkedDebt' }),
        goal({ id: 'none' }),
        goal({ id: 'paused', status: 'paused' }),
      ],
      '2026-01',
      0,
      24,
    );
    expect(forecasts.map((f) => [f.goalId, f.kind])).toEqual([
      ['done', 'done'],
      ['debt', 'debt'],
      ['none', 'never'],
    ]);
    const [slow] = forecastGoals([goal({ target: 1_000_000 })], '2026-01', 10);
    expect(slow).toMatchObject({ kind: 'never', funded: true });
    if (!slow) throw new Error('sem previsão');
    expect(goalForecastText(slow, slow, true)).toBe(
      'Neste ritmo, a meta Viagem leva mais de 20 anos. Um aporte maior encurta o caminho.',
    );
    const [today] = forecastGoals([goal({ fundingMode: 'monthly', monthlyContribution: 500 })], '2026-01', 0);
    if (!today) throw new Error('sem previsão');
    expect(goalForecastText(today, today, false)).toBe(
      'No ritmo de hoje, você bate a meta Viagem em fevereiro de 2026, dentro do prazo.',
    );
  });

  it('aporte do mês já registrado não conta de novo no mês atual', () => {
    const g = { fundingMode: 'monthly', monthlyContribution: 400, target: 1200, deadline: '2027-12-31' } as const;
    const [paid] = forecastGoals([goal({ ...g, current: 400, lastContributionDate: '2026-12-05' })], '2026-12', 0);
    expect(paid).toMatchObject({ kind: 'reach', month: '2027-02' });
    const [notYet] = forecastGoals([goal({ ...g, current: 400, lastContributionDate: '2026-11-05' })], '2026-12', 0);
    expect(notYet).toMatchObject({ kind: 'reach', month: '2027-01' });
  });

  it('meta mensal com prazo vencido diz que o aporte parou de contar', () => {
    const [late] = forecastGoals(
      [goal({ fundingMode: 'monthly', monthlyContribution: 20_000, target: 100_000, deadline: '2026-10-31' })],
      '2026-12',
      0,
    );
    expect(late).toMatchObject({ kind: 'never', funded: false, reason: 'deadlinePassed' });
    if (!late) throw new Error('sem previsão');
    expect(goalForecastText(late, late, false)).toBe(
      'O prazo da meta Viagem já passou, então o aporte mensal dela parou de contar. Ajuste o prazo em Metas ou teste um aporte extra.',
    );
  });

  it('depois do prazo avisa sem julgar e compara com o mês sem cenário', () => {
    const g = goal({ fundingMode: 'monthly', monthlyContribution: 100, target: 1000, deadline: '2026-03-31' });
    const [sim] = forecastGoals([g], '2026-01', 200);
    const [now] = forecastGoals([g], '2026-01', 0);
    expect(now).toMatchObject({ kind: 'never', funded: true });
    const [manual] = forecastGoals([goal({})], '2026-01', 0);
    expect(manual).toMatchObject({ kind: 'never', funded: false });
    if (!manual) throw new Error('sem previsão');
    expect(goalForecastText(manual, manual, false)).toBe(
      'A meta Viagem ainda não tem aporte mensal previsto. Teste um aporte no simulador para ver quando ela fecha.',
    );
    expect(sim).toMatchObject({ kind: 'reach', month: '2026-04', onTime: false });
    if (!sim) throw new Error('sem previsão');
    expect(goalForecastText(sim, now, true)).toBe(
      'Com esse cenário você bate a meta Viagem em abril de 2026, depois do prazo. Ainda dá para ajustar.',
    );
    const [fast] = forecastGoals([g], '2026-01', 900);
    const [slow] = forecastGoals([g], '2026-01', 300);
    if (!fast) throw new Error('sem previsão');
    expect(goalForecastText(fast, slow, true)).toBe(
      'Com esse cenário você bate a meta Viagem em janeiro de 2026 (sem o cenário seria em março de 2026), dentro do prazo.',
    );
  });
});
