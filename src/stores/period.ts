import { create } from 'zustand';

/** Mês de referência no formato `YYYY-MM`. */
export type MonthKey = `${number}-${number}`;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: string): value is MonthKey {
  return MONTH_PATTERN.test(value);
}

function toMonthKey(year: number, monthIndex: number): MonthKey {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}` as MonthKey;
}

/** Mês atual pelo relógio local. */
export function currentMonth(now: Date = new Date()): MonthKey {
  return toMonthKey(now.getFullYear(), now.getMonth());
}

/** Soma (ou subtrai) meses de um `YYYY-MM`, virando o ano quando precisa. */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const match = MONTH_PATTERN.exec(month);
  if (!match) throw new Error(`Mês inválido: ${month}`);
  const total = Number(match[1]) * 12 + (Number(match[2]) - 1) + delta;
  return toMonthKey(Math.floor(total / 12), ((total % 12) + 12) % 12);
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
    if (!isMonthKey(month)) throw new Error(`Mês inválido: ${String(month)}`);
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
