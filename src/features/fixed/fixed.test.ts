import { describe, expect, it } from 'vitest';

import type { Debt } from '@/types/entities';

import { debtRemovalSummary, debtToFormValues, EMPTY_DEBT_FORM, monthGrid, validateDebtForm } from './fixed-view';

describe('validateDebtForm', () => {
  const filled = {
    ...EMPTY_DEBT_FORM,
    name: 'Financiamento do carro',
    installmentAmount: '850,00',
    installmentsTotal: '48',
    installmentsPaid: '34',
    interestRate: '1,49',
    dueDay: '10',
    categoryId: 'cat',
  };

  it('converte para DebtInput (centavos, juros com vírgula)', () => {
    expect(validateDebtForm(filled)).toEqual({
      ok: true,
      input: {
        name: 'Financiamento do carro',
        type: 'loan',
        installmentAmount: 85000,
        installmentsTotal: 48,
        installmentsPaid: 34,
        interestRate: 1.49,
        dueDay: 10,
        categoryId: 'cat',
      },
    });
  });

  it('recorrente não pede total; pagas acima do total e campos vazios dão erro', () => {
    expect(validateDebtForm({ ...filled, type: 'recurring', installmentsTotal: '' }).ok).toBe(true);
    const bad = validateDebtForm({
      ...filled,
      installmentsPaid: '60',
      dueDay: '40',
      installmentAmount: '',
      categoryId: '',
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.installmentsPaid).toBe('Parcelas pagas não podem passar do total.');
    expect(bad.errors.dueDay).toBe('Dia entre 1 e 31.');
    expect(bad.errors.installmentAmount).toMatch(/parcela/);
    expect(bad.errors.categoryId).toBe('Escolha uma categoria.');
  });

  it('ida e volta com a dívida salva', () => {
    const debt: Debt = {
      id: 'd',
      name: 'Empréstimo',
      type: 'installment',
      totalAmount: 120000,
      installmentAmount: 10000,
      installmentsTotal: 12,
      installmentsPaid: 2,
      dueDay: 5,
      categoryId: 'c',
    };
    const result = validateDebtForm(debtToFormValues(debt));
    expect(result).toMatchObject({ ok: true, input: { installmentAmount: 10000, installmentsPaid: 2 } });
  });
});

describe('monthGrid', () => {
  it('semanas de domingo a sábado com dias de fora em branco', () => {
    // dezembro de 2026 começa numa terça
    const grid = monthGrid('2026-12');
    expect(grid[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
    expect(grid.at(-1)?.at(-1)).toBeNull();
  });
});

describe('debtRemovalSummary', () => {
  it('separa as parcelas não pagas em vencidas e futuras, com quantidade e valor', () => {
    const summary = debtRemovalSummary(
      [
        { status: 'paid', date: '2026-10-10', amount: 30_000 },
        { status: 'overdue', date: '2026-11-10', amount: 30_000 },
        { status: 'pending', date: '2026-12-09', amount: 30_000 },
        { status: 'pending', date: '2026-12-10', amount: 30_000 },
        { status: 'pending', date: '2027-01-10', amount: 30_000 },
      ],
      '2026-12-10',
    );
    expect(summary).toEqual({
      overdue: { count: 2, amount: 60_000 },
      upcoming: { count: 2, amount: 60_000 },
    });
  });
});
