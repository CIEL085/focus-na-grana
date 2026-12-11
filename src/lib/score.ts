/**
 * Score de saúde financeira de 0 a 100 (PLANEJAMENTO §4.1), soma de cinco fatores explicáveis:
 *
 * | Fator              | Máx. | Regra                                                                  |
 * | ------------------ | ---- | ---------------------------------------------------------------------- |
 * | Sobra do mês       | 30   | proporcional à sobra/renda, cheio a partir de 20%; 0 se negativa       |
 * | Uso dos cartões    | 20   | cheio até 30% do limite total, zera em 90%                             |
 * | Reserva            | 25   | proporcional aos meses de despesas cobertos, cheio a partir de 6       |
 * | Contas atrasadas   | 15   | nenhuma = 15, uma = 7, duas ou mais = 0                                |
 * | Metas no ritmo     | 10   | proporcional às metas ativas no ritmo, adiantadas ou concluídas; 5 sem metas |
 */
import type { Cents } from '@/types/entities';

import type { GoalPace } from './goals';
import { formatBRL } from './money';

export interface ScoreInput {
  /** Receitas do mês (recebidas + previstas). */
  monthIncome: Cents;
  /** Receitas − despesas do mês. */
  monthBalance: Cents;
  cardsUsed: Cents;
  cardsLimit: Cents;
  /** Meses de despesas cobertos pela reserva de emergência (`null` sem despesa de referência). */
  reserveMonths: number | null;
  overdueCount: number;
  /** Ritmo de cada meta ativa (sem as pausadas/arquivadas). */
  goalPaces: readonly GoalPace[];
}

export type ScoreFactorId = 'leftover' | 'cards' | 'reserve' | 'overdue' | 'goals';

export interface ScoreFactor {
  id: ScoreFactorId;
  label: string;
  points: number;
  max: number;
  /** Frase curta explicando os pontos. */
  message: string;
}

export type ScoreLevel = 'great' | 'good' | 'attention' | 'care';

export interface HealthScore {
  score: number;
  level: ScoreLevel;
  levelLabel: string;
  factors: ScoreFactor[];
}

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
const percent = (ratio: number) => Math.round(ratio * 100);
const months = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function leftoverFactor({ monthIncome, monthBalance }: ScoreInput): ScoreFactor {
  const base = { id: 'leftover', label: 'Sobra do mês', max: 30 } as const;
  if (monthBalance < 0) {
    return { ...base, points: 0, message: `As despesas passaram as receitas em ${formatBRL(-monthBalance)}.` };
  }
  if (monthIncome <= 0) return { ...base, points: 0, message: 'Ainda não há receitas no mês.' };
  const ratio = monthBalance / monthIncome;
  return {
    ...base,
    points: Math.round(30 * clamp01(ratio / 0.2)),
    message: `Sobram ${percent(ratio)}% das receitas do mês.`,
  };
}

function cardsFactor({ cardsUsed, cardsLimit }: ScoreInput): ScoreFactor {
  const base = { id: 'cards', label: 'Uso dos cartões', max: 20 } as const;
  if (cardsLimit <= 0) return { ...base, points: 20, message: 'Nenhum limite de cartão em uso.' };
  const ratio = cardsUsed / cardsLimit;
  return {
    ...base,
    points: Math.round(20 * clamp01((0.9 - ratio) / 0.6)),
    message: `${percent(ratio)}% do limite dos cartões comprometido.`,
  };
}

function reserveFactor({ reserveMonths }: ScoreInput): ScoreFactor {
  const base = { id: 'reserve', label: 'Reserva de emergência', max: 25 } as const;
  if (reserveMonths === null) return { ...base, points: 0, message: 'Ainda sem despesas para medir a reserva.' };
  const label = months.format(reserveMonths);
  return {
    ...base,
    points: Math.round(25 * clamp01(reserveMonths / 6)),
    message: `A reserva cobre ${label} ${label === '1' ? 'mês' : 'meses'} de despesas (o alvo comum é 6).`,
  };
}

function overdueFactor({ overdueCount }: ScoreInput): ScoreFactor {
  const base = { id: 'overdue', label: 'Contas em dia', max: 15 } as const;
  if (overdueCount <= 0) return { ...base, points: 15, message: 'Nenhuma conta atrasada.' };
  if (overdueCount === 1) return { ...base, points: 7, message: 'Uma conta atrasada.' };
  return { ...base, points: 0, message: `${overdueCount} contas atrasadas.` };
}

function goalsFactor({ goalPaces }: ScoreInput): ScoreFactor {
  const base = { id: 'goals', label: 'Metas no ritmo', max: 10 } as const;
  if (goalPaces.length === 0) return { ...base, points: 5, message: 'Nenhuma meta ativa: que tal criar uma?' };
  const ok = goalPaces.filter((p) => p !== 'behind').length;
  return {
    ...base,
    points: Math.round((10 * ok) / goalPaces.length),
    message: `${ok} de ${goalPaces.length} ${goalPaces.length === 1 ? 'meta' : 'metas'} no ritmo.`,
  };
}

const LEVELS: readonly { min: number; level: ScoreLevel; label: string }[] = [
  { min: 80, level: 'great', label: 'Ótima' },
  { min: 60, level: 'good', label: 'Boa' },
  { min: 40, level: 'attention', label: 'Pede atenção' },
  { min: 0, level: 'care', label: 'Vamos cuidar juntos' },
];

export function healthScore(input: ScoreInput): HealthScore {
  const factors = [leftoverFactor, cardsFactor, reserveFactor, overdueFactor, goalsFactor].map((f) => f(input));
  const score = factors.reduce((sum, f) => sum + f.points, 0);
  const tier = LEVELS.find((l) => score >= l.min) ?? { level: 'care', label: 'Vamos cuidar juntos' };
  return { score, level: tier.level, levelLabel: tier.label, factors };
}
