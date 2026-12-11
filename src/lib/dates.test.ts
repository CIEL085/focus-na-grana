import { describe, expect, it } from 'vitest';

import {
  addDaysISO,
  addMonthsToMonth,
  dateInMonth,
  daysInMonth,
  differenceInCalendarMonths,
  differenceInDays,
  formatDate,
  isIsoDate,
  isYearMonth,
  monthLabel,
  monthLabelShort,
  monthOf,
  monthRange,
  todayISO,
} from './dates';

describe('validação', () => {
  it('isIsoDate rejeita datas impossíveis', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('26-01-01')).toBe(false);
  });

  it('isYearMonth', () => {
    expect(isYearMonth('2026-12')).toBe(true);
    expect(isYearMonth('2026-00')).toBe(false);
    expect(isYearMonth('2026-1')).toBe(false);
  });
});

describe('meses', () => {
  it('addMonthsToMonth atravessa o ano nos dois sentidos', () => {
    expect(addMonthsToMonth('2026-12', 1)).toBe('2027-01');
    expect(addMonthsToMonth('2026-12', 14)).toBe('2028-02');
    expect(addMonthsToMonth('2026-01', -1)).toBe('2025-12');
    expect(addMonthsToMonth('2026-03', -15)).toBe('2024-12');
    expect(addMonthsToMonth('2026-05', 0)).toBe('2026-05');
  });

  it('differenceInCalendarMonths', () => {
    expect(differenceInCalendarMonths('2027-02', '2026-12')).toBe(2);
    expect(differenceInCalendarMonths('2026-12', '2026-12')).toBe(0);
    expect(differenceInCalendarMonths('2026-01', '2026-12')).toBe(-11);
  });

  it('monthRange é inclusivo', () => {
    expect(monthRange('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(monthRange('2026-03', '2026-01')).toEqual([]);
  });

  it('monthOf', () => {
    expect(monthOf('2026-12-31')).toBe('2026-12');
  });
});

describe('dias', () => {
  it('daysInMonth considera ano bissexto', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-04')).toBe(30);
    expect(daysInMonth('2026-12')).toBe(31);
  });

  it('dateInMonth limita o dia ao fim do mês (dia 31 em mês curto)', () => {
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28');
    expect(dateInMonth('2028-02', 31)).toBe('2028-02-29');
    expect(dateInMonth('2026-04', 31)).toBe('2026-04-30');
    expect(dateInMonth('2026-12', 5)).toBe('2026-12-05');
  });

  it('addDaysISO atravessa mês e ano', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysISO('2026-12-10', 15)).toBe('2026-12-25');
  });

  it('differenceInDays', () => {
    expect(differenceInDays('2027-01-01', '2026-12-31')).toBe(1);
    expect(differenceInDays('2026-12-10', '2026-12-10')).toBe(0);
    expect(differenceInDays('2026-03-29', '2026-03-25')).toBe(4);
  });

  it('todayISO usa a data local', () => {
    expect(todayISO(new Date(2026, 11, 10, 23, 59))).toBe('2026-12-10');
    expect(todayISO(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  });
});

describe('formatação pt-BR', () => {
  it('formatDate', () => {
    expect(formatDate('2026-12-05')).toBe('05/12/2026');
    expect(formatDate('2026-12-05', "d 'de' MMMM")).toBe('5 de dezembro');
  });

  it('monthLabel', () => {
    expect(monthLabel('2026-12')).toBe('dezembro de 2026');
    expect(monthLabel('2027-03')).toBe('março de 2027');
  });

  it('monthLabelShort', () => {
    expect(monthLabelShort('2026-12')).toBe('dez/26');
  });
});

describe('monthLabel com ano de 4 dígitos', () => {
  it('não converte anos < 100 em 19xx', () => {
    expect(monthLabel('0099-01')).toBe('janeiro de 0099');
  });
});
