import { describe, expect, it } from 'vitest';

import {
  addDaysISO,
  addMonthsToMonth,
  dateInFinancialMonth,
  dateInMonth,
  DEFAULT_TIME_ZONE,
  daysInMonth,
  differenceInCalendarMonths,
  daysInFinancialMonth,
  differenceInDays,
  financialMonthEnd,
  financialMonthOf,
  financialMonthStart,
  formatDate,
  isIsoDate,
  isYearMonth,
  monthLabel,
  monthLabelShort,
  monthOf,
  monthRange,
  setAppCalendar,
  todayISO,
  toIsoDate,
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

  it('todayISO segue o fuso pedido, não o da máquina', () => {
    // 01/01/2027 02:30 UTC ainda é 31/12 em São Paulo (UTC−3) e já é 01/01 em Lisboa/UTC
    const instant = new Date('2027-01-01T02:30:00Z');
    expect(todayISO(instant, 'America/Sao_Paulo')).toBe('2026-12-31');
    expect(todayISO(instant, 'UTC')).toBe('2027-01-01');
    expect(todayISO(instant, 'Asia/Tokyo')).toBe('2027-01-01');
    // Rio Branco (UTC−5) está um dia atrás de São Paulo no começo da madrugada
    const dawn = new Date('2026-12-10T03:00:00Z');
    expect(todayISO(dawn, 'America/Sao_Paulo')).toBe('2026-12-10');
    expect(todayISO(dawn, 'America/Rio_Branco')).toBe('2026-12-09');
  });

  it('todayISO usa o fuso das Configurações quando não recebe um', () => {
    const instant = new Date('2027-01-01T02:30:00Z');
    expect(todayISO(instant)).toBe('2026-12-31'); // padrão: America/Sao_Paulo
    setAppCalendar({ timeZone: 'UTC' });
    try {
      expect(todayISO(instant)).toBe('2027-01-01');
    } finally {
      setAppCalendar({ timeZone: DEFAULT_TIME_ZONE });
    }
  });

  it('toIsoDate usa a data local de um Date', () => {
    expect(toIsoDate(new Date(2026, 11, 10, 23, 59))).toBe('2026-12-10');
    expect(toIsoDate(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  });
});

describe('mês financeiro', () => {
  it('com início no dia 1 é o mês de calendário', () => {
    expect(financialMonthStart('2026-12', 1)).toBe('2026-12-01');
    expect(financialMonthEnd('2026-12', 1)).toBe('2026-12-31');
    expect(financialMonthEnd('2028-02', 1)).toBe('2028-02-29');
    for (const d of ['2026-12-01', '2026-12-15', '2026-12-31']) expect(financialMonthOf(d, 1)).toBe('2026-12');
  });

  it.each([5, 15, 28])('com início no dia %i: vai do dia ao dia anterior do mês seguinte', (day) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    expect(financialMonthStart('2026-12', day)).toBe(`2026-12-${pad(day)}`);
    expect(financialMonthEnd('2026-12', day)).toBe(`2027-01-${pad(day - 1)}`);
    expect(financialMonthOf(`2026-12-${pad(day)}`, day)).toBe('2026-12');
    expect(financialMonthOf(`2027-01-${pad(day - 1)}`, day)).toBe('2026-12');
    expect(financialMonthOf(`2027-01-${pad(day)}`, day)).toBe('2027-01');
    expect(financialMonthOf(`2026-12-${pad(day - 1)}`, day)).toBe('2026-11');
  });

  it('vira o ano e respeita fevereiro e ano bissexto', () => {
    expect(financialMonthOf('2027-01-04', 5)).toBe('2026-12');
    expect(financialMonthOf('2027-01-05', 5)).toBe('2027-01');
    expect(financialMonthEnd('2027-01', 28)).toBe('2027-02-27');
    expect(financialMonthEnd('2028-01', 28)).toBe('2028-02-27');
    expect(daysInFinancialMonth('2027-02', 28)).toBe(28); // 28/02 a 27/03
    expect(daysInFinancialMonth('2027-01', 28)).toBe(31); // 28/01 a 27/02
    expect(daysInFinancialMonth('2026-12', 1)).toBe(31);
  });

  it('dia de início maior que o mês: usa o último dia do mês', () => {
    expect(financialMonthStart('2026-02', 30)).toBe('2026-02-28');
    expect(financialMonthOf('2026-02-28', 30)).toBe('2026-02');
    expect(financialMonthOf('2026-02-27', 30)).toBe('2026-01');
    expect(financialMonthEnd('2026-01', 30)).toBe('2026-02-27');
  });

  it('dateInFinancialMonth: dia do mês que cai dentro do mês financeiro', () => {
    expect(dateInFinancialMonth('2026-12', 10, 1)).toBe('2026-12-10');
    expect(dateInFinancialMonth('2026-12', 10, 5)).toBe('2026-12-10');
    expect(dateInFinancialMonth('2026-12', 3, 5)).toBe('2027-01-03');
    expect(dateInFinancialMonth('2026-12', 31, 5)).toBe('2026-12-31');
    expect(dateInFinancialMonth('2027-02', 31, 5)).toBe('2027-02-28');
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
