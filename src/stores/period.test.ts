import { describe, expect, it } from 'vitest';

import { currentMonth, isMonthKey, shiftMonth } from './period';

describe('period', () => {
  it('formata o mês atual como YYYY-MM', () => {
    expect(currentMonth(new Date(2026, 0, 31))).toBe('2026-01');
    expect(currentMonth(new Date(2026, 11, 1))).toBe('2026-12');
  });

  it('avança e volta meses virando o ano', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });

  it('valida o formato do mês', () => {
    expect(isMonthKey('2026-07')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-7')).toBe(false);
  });
});
