import { describe, expect, it } from 'vitest';

import { activeChips, EMPTY_FILTERS, toServiceFilters } from './variable-filters';

const names = {
  category: (id: string) => `Cat ${id}`,
  tag: (id: string) => `tag${id}`,
  source: (value: string) => `Fonte ${value}`,
};

describe('toServiceFilters', () => {
  it('sem filtros usa o mês da topbar e só gastos variáveis', () => {
    expect(toServiceFilters(EMPTY_FILTERS, '2026-12')).toEqual({ kind: 'variable', month: '2026-12' });
  });

  it('combina período, listas, cartão, faixa de valor e texto', () => {
    const filters = toServiceFilters(
      {
        period: 'custom',
        from: '2026-11-01',
        to: '2026-11-30',
        categoryIds: ['a'],
        tagIds: ['t'],
        source: 'card:c1',
        min: '10',
        max: '1.000,50',
        text: '  ifood ',
      },
      '2026-12',
    );
    expect(filters).toEqual({
      kind: 'variable',
      from: '2026-11-01',
      to: '2026-11-30',
      categoryIds: ['a'],
      tagIds: ['t'],
      cardId: 'c1',
      minAmount: 1000,
      maxAmount: 100050,
      text: 'ifood',
    });
  });

  it('conta vira accountId e valor ilegível não filtra', () => {
    expect(toServiceFilters({ ...EMPTY_FILTERS, source: 'account:a1', min: 'abc' }, '2026-12')).toEqual({
      kind: 'variable',
      month: '2026-12',
      accountId: 'a1',
    });
  });
});

describe('activeChips', () => {
  it('um chip por filtro, e remover devolve o estado sem ele', () => {
    const state = { ...EMPTY_FILTERS, categoryIds: ['a', 'b'], tagIds: ['t'], max: '50', text: 'pão' };
    const chips = activeChips(state, names);
    expect(chips.map((c) => c.label)).toEqual(['Cat a', 'Cat b', '#tagt', 'Até R$ 50,00', '“pão”']);
    expect(chips[0]?.without.categoryIds).toEqual(['b']);
    expect(chips.at(-1)?.without.text).toBe('');
  });

  it('o mês padrão não vira chip; período personalizado vira', () => {
    expect(activeChips(EMPTY_FILTERS, names)).toEqual([]);
    const [chip] = activeChips({ ...EMPTY_FILTERS, period: 'custom', from: '2026-11-01' }, names);
    expect(chip?.label).toBe('De 01/11/2026 até hoje em diante');
    expect(chip?.without.period).toBe('month');
  });
});
