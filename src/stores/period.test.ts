import { describe, expect, it } from 'vitest';

import { currentMonth, isMonthKey, MAX_MONTH, MIN_MONTH, shiftMonth, usePeriod } from './period';

describe('period', () => {
  it('formata o mês atual como YYYY-MM', () => {
    expect(currentMonth(new Date('2026-01-31T15:00:00Z'))).toBe('2026-01');
    expect(currentMonth(new Date('2026-12-01T15:00:00Z'))).toBe('2026-12');
    // 01/01 02:00 UTC ainda é 31/12 em Brasília: o mês atual é dezembro
    expect(currentMonth(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12');
  });

  it('avança e volta meses virando o ano', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });

  it('para nos limites da faixa em vez de gerar mês inválido', () => {
    expect(shiftMonth(MIN_MONTH, -1)).toBe('1900-01');
    expect(shiftMonth('1900-03', -10)).toBe('1900-01');
    expect(shiftMonth(MAX_MONTH, 1)).toBe('9999-12');
  });

  it('rejeita deslocamento fracionário e mês fora do formato', () => {
    expect(() => shiftMonth('2026-02', 0.5)).toThrow(RangeError);
    expect(() => shiftMonth('2026-02', Number.NaN)).toThrow(RangeError);
    expect(() => shiftMonth('999-12', 1)).toThrow(RangeError);
    expect(() => shiftMonth('1000-01', -1)).toThrow(RangeError);
  });

  it('valida o formato e a faixa do mês', () => {
    expect(isMonthKey('2026-07')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-7')).toBe(false);
    expect(isMonthKey('0099-01')).toBe(false);
    expect(isMonthKey('1899-12')).toBe(false);
    expect(isMonthKey('10000-01')).toBe(false);
  });

  it('o store recusa ano de dois dígitos (exibiria 19xx)', () => {
    expect(() => {
      usePeriod.getState().setMonth('0099-01');
    }).toThrow(RangeError);
  });
});
