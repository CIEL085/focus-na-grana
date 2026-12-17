import { create } from 'zustand';

import { addMonthsToMonth, differenceInCalendarMonths, financialMonthOf, getAppCalendar, todayISO } from '@/lib/dates';

/** Mês de referência no formato `YYYY-MM`. */
export type MonthKey = `${number}-${number}`;

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Faixa do período global: anos de 4 dígitos a partir de 1900. Antes disso não há uso no app,
 * e anos abaixo de 100 viram 19xx no `Date` (a formatação mostraria o ano errado).
 */
export const MIN_MONTH: MonthKey = '1900-01';
export const MAX_MONTH: MonthKey = '9999-12';

export function isMonthKey(value: string): value is MonthKey {
  // Com o formato fixo `YYYY-MM`, a comparação de strings é a mesma da cronológica
  return MONTH_PATTERN.test(value) && value >= MIN_MONTH && value <= MAX_MONTH;
}

/** Mês financeiro de hoje, no fuso e com o dia de início das Configurações (padrão: Brasília, dia 1 = calendário). */
export function currentMonth(now: Date = new Date()): MonthKey {
  return financialMonthOf(todayISO(now), getAppCalendar().monthStartDay) as MonthKey;
}

/**
 * Soma (ou subtrai) meses inteiros de um `YYYY-MM`, virando o ano quando precisa.
 * Nos limites da faixa ({@link MIN_MONTH}..{@link MAX_MONTH}) o mês para no limite.
 */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  if (!isMonthKey(month)) throw new RangeError(`Mês inválido: ${String(month)}`);
  if (!Number.isInteger(delta)) throw new RangeError(`Deslocamento de meses precisa ser inteiro: ${delta}`);
  const span = differenceInCalendarMonths(MAX_MONTH, MIN_MONTH);
  const offset = Math.min(Math.max(differenceInCalendarMonths(month, MIN_MONTH) + delta, 0), span);
  return addMonthsToMonth(MIN_MONTH, offset) as MonthKey;
}

interface PeriodState {
  month: MonthKey;
  setMonth: (month: MonthKey) => void;
  previousMonth: () => void;
  nextMonth: () => void;
  resetToCurrentMonth: () => void;
}

/** Período global (§4.1). Não é persistido: toda visita abre no mês atual. */
export const usePeriod = create<PeriodState>()((set) => ({
  month: currentMonth(),
  setMonth: (month) => {
    if (!isMonthKey(month)) throw new RangeError(`Mês inválido: ${String(month)}`);
    set({ month });
  },
  previousMonth: () => {
    set((s) => ({ month: shiftMonth(s.month, -1) }));
  },
  nextMonth: () => {
    set((s) => ({ month: shiftMonth(s.month, 1) }));
  },
  resetToCurrentMonth: () => {
    set({ month: currentMonth() });
  },
}));
