import { describe, expect, it } from 'vitest';

import { formatBRL, formatBRLCompact, parseBRL, splitInstallments } from './money';

const plain = (s: string) => s.replaceAll(' ', ' ');

describe('formatBRL', () => {
  it('formata centavos em reais pt-BR', () => {
    expect(plain(formatBRL(123456))).toBe('R$ 1.234,56');
    expect(plain(formatBRL(0))).toBe('R$ 0,00');
    expect(plain(formatBRL(5))).toBe('R$ 0,05');
  });

  it('formata negativos', () => {
    expect(plain(formatBRL(-1990))).toContain('19,90');
    expect(plain(formatBRL(-1990))).toContain('-');
  });
});

describe('formatBRLCompact', () => {
  it('usa mil e mi', () => {
    expect(plain(formatBRLCompact(95_000))).toBe('R$ 950,00');
    expect(formatBRLCompact(123_400)).toBe('R$ 1,2 mil');
    expect(formatBRLCompact(250_000_000)).toBe('R$ 2,5 mi');
    expect(formatBRLCompact(-5_000_000)).toBe('-R$ 50 mil');
  });
});

describe('parseBRL', () => {
  it('lê o formato pt-BR', () => {
    expect(parseBRL('1.234,56')).toBe(123456);
    expect(parseBRL('R$ 1.234,56')).toBe(123456);
    expect(parseBRL('0,99')).toBe(99);
    expect(parseBRL('10,5')).toBe(1050);
    expect(parseBRL(',50')).toBe(50);
    expect(parseBRL('2.500')).toBe(250000);
    expect(parseBRL('12.5')).toBe(1250);
    expect(parseBRL('300')).toBe(30000);
  });

  it('lê negativos', () => {
    expect(parseBRL('-1.000,00')).toBe(-100000);
  });

  it('rejeita entradas inválidas', () => {
    expect(parseBRL('')).toBeNull();
    expect(parseBRL('abc')).toBeNull();
    expect(parseBRL('1,234')).toBeNull();
    expect(parseBRL('1,2,3')).toBeNull();
    expect(parseBRL('12.34.5')).toBeNull();
    expect(parseBRL('R$')).toBeNull();
  });

  it('só aceita "R$" no começo (antes ou depois do sinal)', () => {
    expect(parseBRL('1R$2,34')).toBeNull();
    expect(parseBRL('12,34R$')).toBeNull();
    expect(parseBRL('R$R$ 10')).toBeNull();
    expect(parseBRL('1 R$ 2,34')).toBeNull();
    expect(parseBRL('-R$ 10,50')).toBe(-1050);
    expect(parseBRL('R$ -10,50')).toBe(-1050);
    expect(parseBRL('-R$ -10,50')).toBeNull();
  });

  it('é inverso de formatBRL para valores comuns', () => {
    for (const cents of [0, 1, 99, 100, 123456, 99999999]) {
      expect(parseBRL(plain(formatBRL(cents)))).toBe(cents);
    }
  });
});

describe('splitInstallments', () => {
  it('divide exato', () => {
    expect(splitInstallments(1200, 3)).toEqual([400, 400, 400]);
  });

  it('a sobra de centavos vai na 1ª parcela', () => {
    expect(splitInstallments(1000, 3)).toEqual([334, 333, 333]);
    expect(splitInstallments(10, 4)).toEqual([4, 2, 2, 2]);
    expect(splitInstallments(1, 3)).toEqual([1, 0, 0]);
  });

  it('a soma sempre fecha o total', () => {
    for (const [total, n] of [
      [99_999, 7],
      [123_457, 12],
      [1, 1],
      [0, 5],
    ] as const) {
      expect(splitInstallments(total, n).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it('rejeita argumentos inválidos', () => {
    expect(() => splitInstallments(100, 0)).toThrow(RangeError);
    expect(() => splitInstallments(10.5, 2)).toThrow(RangeError);
    expect(() => splitInstallments(-1, 2)).toThrow(RangeError);
  });
});
