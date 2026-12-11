import type { Cents } from '@/types/entities';

/** Contas das mini-calculadoras. Valores em centavos; taxas em % (1,5 = 1,5%). Aporte no fim de cada mês. */

export type RateUnit = 'month' | 'year';

export const MAX_MONTHS = 600;

/** Taxa ao mês equivalente (ao ano vira mensal composta: (1 + a)^(1/12) − 1). */
export function monthlyRateOf(ratePercent: number, unit: RateUnit): number {
  const r = ratePercent / 100;
  return unit === 'month' ? r : Math.pow(1 + r, 1 / 12) - 1;
}

/** "1,5" ou "1.5" → 1.5. Aceita de 0 a 100; senão `null`. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace('%', '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}

/** Prazo em meses inteiros de 1 a `MAX_MONTHS`; senão `null`. */
export function parseMonths(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= MAX_MONTHS ? n : null;
}

export interface CompoundInput {
  initial: Cents;
  monthly: Cents;
  ratePercent: number;
  unit: RateUnit;
  months: number;
}

export interface CompoundPoint {
  month: number;
  invested: Cents;
  total: Cents;
}

export interface CompoundResult {
  final: Cents;
  invested: Cents;
  interest: Cents;
  /** Mês 0 (só o aporte inicial) até o último mês. */
  points: CompoundPoint[];
}

export function compoundInterest({ initial, monthly, ratePercent, unit, months }: CompoundInput): CompoundResult {
  const r = monthlyRateOf(ratePercent, unit);
  let balance = initial;
  const points: CompoundPoint[] = [{ month: 0, invested: initial, total: initial }];
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + r) + monthly;
    points.push({ month: m, invested: initial + monthly * m, total: Math.round(balance) });
  }
  const final = Math.round(balance);
  const invested = initial + monthly * months;
  return { final, invested, interest: final - invested, points };
}

/**
 * Quanto guardar por mês para ter `target` em `months` meses, partindo de `initial`.
 * Sem rendimento: (alvo − inicial) / meses. Com taxa r: tira o que o inicial rende e usa o valor futuro de uma
 * série de aportes, (alvo − inicial·(1+r)^n) · r / ((1+r)^n − 1). Arredonda para cima (o centavo a mais garante o alvo).
 */
export function monthlyToReach(target: Cents, months: number, monthlyRate: number, initial: Cents = 0): Cents {
  const growth = Math.pow(1 + monthlyRate, months);
  // growth === 1: taxa tão pequena que (1 + r) vira 1 em ponto flutuante (dividiria por zero).
  if (monthlyRate <= 0 || growth === 1) return Math.max(0, Math.ceil((target - initial) / months));
  const missing = target - initial * growth;
  if (missing <= 0) return 0;
  return Math.ceil((missing * monthlyRate) / (growth - 1));
}

export interface ReservePlan {
  target: Cents;
  missing: Cents;
  /** 0 a 1. */
  progress: number;
}

export function reservePlan(monthlyExpenses: Cents, months: number, current: Cents): ReservePlan {
  const target = monthlyExpenses * months;
  return {
    target,
    missing: Math.max(0, target - current),
    progress: target <= 0 ? 0 : Math.min(1, current / target),
  };
}
