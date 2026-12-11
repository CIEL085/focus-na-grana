/** Lógica pura da Projeção (§4.6): cenário do simulador, comparativo, alertas e previsão das metas. */
import { addMonthsToMonth, monthLabel, monthOf } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { ProjectionPoint, ProjectionResult, ProjectionScenario } from '@/lib/projection';
import type { GoalProgress } from '@/services/types';
import type { Cents, YearMonth } from '@/types/entities';

export type Horizon = '6' | '12' | '24';

/** Valores dos sliders: corte em % numa categoria, renda e aporte extras em reais inteiros por mês. */
export interface ScenarioForm {
  categoryId: string | null;
  cutPercent: number;
  extraIncome: number;
  extraContribution: number;
}

export const EMPTY_SCENARIO: ScenarioForm = { categoryId: null, cutPercent: 0, extraIncome: 0, extraContribution: 0 };

export function isScenarioEmpty(s: ScenarioForm): boolean {
  return (s.categoryId === null || s.cutPercent === 0) && s.extraIncome === 0 && s.extraContribution === 0;
}

/** Sliders → cenário do `projectBalance` (reais → centavos). Cenário vazio vira `undefined` (mesmo cache da linha atual). */
export function toProjectionScenario(s: ScenarioForm): ProjectionScenario | undefined {
  if (isScenarioEmpty(s)) return undefined;
  const scenario: ProjectionScenario = {};
  if (s.categoryId !== null && s.cutPercent > 0) scenario.cortePorCategoria = { [s.categoryId]: s.cutPercent };
  if (s.extraIncome > 0) scenario.rendaExtraMensal = s.extraIncome * 100;
  if (s.extraContribution > 0) scenario.aporteExtraMensal = s.extraContribution * 100;
  return scenario;
}

// ----------------------------------------------------------------- gráfico e números

export interface ChartRow {
  month: YearMonth;
  current: Cents;
  simulated: Cents;
}

export function chartRows(current: readonly ProjectionPoint[], simulated: readonly ProjectionPoint[]): ChartRow[] {
  return current.map((p, i) => ({ month: p.month, current: p.balance, simulated: simulated[i]?.balance ?? p.balance }));
}

export interface LineStats {
  final: Cents;
  min: Cents;
  minMonth: YearMonth | null;
}

export function lineStats(points: readonly ProjectionPoint[]): LineStats {
  let min: ProjectionPoint | undefined;
  for (const p of points) if (!min || p.balance < min.balance) min = p;
  return { final: points.at(-1)?.balance ?? 0, min: min?.balance ?? 0, minMonth: min?.month ?? null };
}

export interface Comparison {
  current: LineStats;
  simulated: LineStats;
  /** Saldo final simulado − atual. */
  difference: Cents;
}

export function compareProjections(current: ProjectionResult, simulated: ProjectionResult): Comparison {
  const a = lineStats(current.points);
  const b = lineStats(simulated.points);
  return { current: a, simulated: b, difference: b.final - a.final };
}

export interface ProjectionAlert {
  tone: 'danger' | 'success' | 'info';
  text: string;
}

/** Alertas do saldo negativo, na linha atual e na simulada. */
export function projectionAlerts(
  current: ProjectionResult,
  simulated: ProjectionResult | null,
  horizonLabel: string,
): ProjectionAlert[] {
  const alerts: ProjectionAlert[] = [];
  const now = current.firstNegativeMonth;
  const sim = simulated?.firstNegativeMonth ?? null;
  if (now) {
    alerts.push({
      tone: 'danger',
      text: `Em ${monthLabel(now)} o saldo fica negativo se tudo seguir como está. Dá tempo de ajustar.`,
    });
  } else {
    alerts.push({ tone: 'success', text: `Seu saldo fica positivo nos próximos ${horizonLabel}. Bom sinal!` });
  }
  if (simulated) {
    if (now && !sim) alerts.push({ tone: 'success', text: 'Com esse cenário o saldo não fica negativo no período.' });
    else if (sim && now && sim > now)
      alerts.push({ tone: 'info', text: `Com esse cenário o aperto fica para ${monthLabel(sim)}: ganha tempo.` });
    else if (sim && sim !== now)
      alerts.push({ tone: 'danger', text: `Com esse cenário o saldo fica negativo em ${monthLabel(sim)}.` });
  }
  return alerts;
}

/** Resumo em texto do gráfico (leitor de tela e legenda visível). */
export function chartSummary(rows: readonly ChartRow[], withScenario: boolean): string {
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) return 'Sem meses para projetar.';
  const base = `De ${monthLabel(first.month)} a ${monthLabel(last.month)}, o saldo previsto vai de ${formatBRL(first.current)} para ${formatBRL(last.current)}.`;
  return withScenario ? `${base} No cenário simulado, termina em ${formatBRL(last.simulated)}.` : base;
}

// ------------------------------------------------------------------- metas no cenário

/** Até quando procurar o mês da meta (20 anos). */
export const GOAL_HORIZON_MONTHS = 240;

export type GoalForecast =
  | { goalId: string; name: string; color: string; kind: 'done' }
  | { goalId: string; name: string; color: string; kind: 'debt' }
  /** `funded`: recebe algum aporte (previsto ou extra) e mesmo assim passa do horizonte. */
  | {
      goalId: string;
      name: string;
      color: string;
      kind: 'never';
      funded: boolean;
      /** Meta mensal com aporte previsto, mas o prazo já passou (o aporte parou de contar). */
      reason?: 'deadlinePassed';
    }
  | { goalId: string; name: string; color: string; kind: 'reach'; month: YearMonth; onTime: boolean };

type ForecastGoal = Pick<GoalProgress, 'current' | 'target' | 'lastContributionDate'> & {
  goal: Pick<
    GoalProgress['goal'],
    'id' | 'name' | 'color' | 'deadline' | 'priority' | 'status' | 'fundingMode' | 'monthlyContribution'
  >;
};

/**
 * Em que mês cada meta ativa chega ao alvo. Todo mês, a partir de `startMonth` (o primeiro aporte), cada meta
 * recebe o aporte mensal previsto dela (modo `monthly`, até o mês do prazo, como na projeção) e o aporte extra
 * do cenário vai para a meta mais prioritária ainda não concluída; o que sobra quando ela fecha passa para a
 * próxima no mesmo mês. Metas vinculadas a dívida seguem as parcelas e ficam de fora do aporte extra.
 */
export function forecastGoals(
  goals: readonly ForecastGoal[],
  startMonth: YearMonth,
  extraMonthly: Cents,
  horizon = GOAL_HORIZON_MONTHS,
): GoalForecast[] {
  const active = goals.filter((g) => g.goal.status === 'active').sort((a, b) => a.goal.priority - b.goal.priority);
  const result = new Map<string, GoalForecast>();
  const pending: { g: ForecastGoal; saved: Cents }[] = [];

  for (const g of active) {
    const { id, name, color } = g.goal;
    if (g.current >= g.target) result.set(id, { goalId: id, name, color, kind: 'done' });
    else if (g.goal.fundingMode === 'linkedDebt') result.set(id, { goalId: id, name, color, kind: 'debt' });
    else pending.push({ g, saved: g.current });
  }

  for (let i = 0; i < horizon && pending.some((p) => !result.has(p.g.goal.id)); i++) {
    const month = addMonthsToMonth(startMonth, i);
    let pool = extraMonthly;
    for (const p of pending) {
      const { goal, target } = p.g;
      if (result.has(goal.id)) continue;
      // O aporte deste mês já registrado está em `current`: não soma de novo.
      const paidNow =
        month === startMonth &&
        p.g.lastContributionDate !== undefined &&
        monthOf(p.g.lastContributionDate) === startMonth;
      if (goal.fundingMode === 'monthly' && month <= monthOf(goal.deadline) && !paidNow) {
        p.saved += goal.monthlyContribution ?? 0;
      }
      const take = Math.min(pool, Math.max(0, target - p.saved));
      p.saved += take;
      pool -= take;
      if (p.saved >= target) {
        result.set(goal.id, {
          goalId: goal.id,
          name: goal.name,
          color: goal.color,
          kind: 'reach',
          month,
          onTime: month <= monthOf(goal.deadline),
        });
      }
    }
  }

  const hasMonthly = (g: ForecastGoal) => g.goal.fundingMode === 'monthly' && (g.goal.monthlyContribution ?? 0) > 0;
  const funded = (g: ForecastGoal) => extraMonthly > 0 || (hasMonthly(g) && startMonth <= monthOf(g.goal.deadline));
  const deadlinePassed = (g: ForecastGoal) => hasMonthly(g) && startMonth > monthOf(g.goal.deadline);
  return active.map(
    (g) =>
      result.get(g.goal.id) ?? {
        goalId: g.goal.id,
        name: g.goal.name,
        color: g.goal.color,
        kind: 'never',
        funded: funded(g),
        ...(deadlinePassed(g) && { reason: 'deadlinePassed' as const }),
      },
  );
}

/** Frase de uma meta no cenário, comparando com o mês sem o cenário quando muda. */
export function goalForecastText(
  simulated: GoalForecast,
  current: GoalForecast | undefined,
  withScenario: boolean,
): string {
  switch (simulated.kind) {
    case 'done':
      return `A meta ${simulated.name} já foi alcançada. Parabéns!`;
    case 'debt':
      return `A meta ${simulated.name} acompanha as parcelas da dívida: ela fecha junto com a última parcela.`;
    case 'never':
      return simulated.funded
        ? `Neste ritmo, a meta ${simulated.name} leva mais de 20 anos. Um aporte maior encurta o caminho.`
        : simulated.reason === 'deadlinePassed'
          ? `O prazo da meta ${simulated.name} já passou, então o aporte mensal dela parou de contar. Ajuste o prazo em Metas ou teste um aporte extra.`
          : `A meta ${simulated.name} ainda não tem aporte mensal previsto. Teste um aporte no simulador para ver quando ela fecha.`;
    case 'reach': {
      const when = monthLabel(simulated.month);
      const lead = withScenario ? 'Com esse cenário você bate' : 'No ritmo de hoje, você bate';
      const base = `${lead} a meta ${simulated.name} em ${when}`;
      const pace = simulated.onTime ? ', dentro do prazo.' : ', depois do prazo. Ainda dá para ajustar.';
      if (current?.kind === 'reach' && current.month !== simulated.month) {
        return `${base} (sem o cenário seria em ${monthLabel(current.month)})${pace}`;
      }
      return `${base}${pace}`;
    }
  }
}
