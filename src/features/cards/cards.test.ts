import { describe, expect, it } from 'vitest';

import type { Invoice } from '@/services/types';
import type { Card, Transaction } from '@/types/entities';

import { cardToFormValues, EMPTY_CARD_FORM, previewFromForm, validateCardForm, type CardFormValues } from './card-form';
import {
  backCardSelectors,
  frozenWhileOpen,
  groupByDay,
  invoiceWindow,
  limitColor,
  spendingByCategory,
  stackDepth,
  wrapIndex,
} from './card-view';

const filled: CardFormValues = {
  ...EMPTY_CARD_FORM,
  nickname: 'Roxinho',
  bank: 'Banco Teste',
  last4: '1234',
  limit: '5.000,50',
  closingDay: '25',
  dueDay: '5',
};

describe('validateCardForm', () => {
  it('converte o formulário em CardInput (limite em centavos, dias em número)', () => {
    const result = validateCardForm(filled);
    expect(result).toEqual({
      ok: true,
      input: { ...filled, limit: 500050, closingDay: 25, dueDay: 5 },
    });
  });

  it('usa as mensagens do schema e a do limite ilegível', () => {
    const result = validateCardForm({ ...filled, nickname: ' ', last4: '12a', limit: 'muito', closingDay: '40' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      nickname: 'Informe o apelido do cartão.',
      last4: 'Informe apenas os 4 últimos dígitos.',
      limit: 'Informe o limite em reais, ex.: 5.000,00.',
      closingDay: 'Dia entre 1 e 31.',
    });
  });

  it('recusa limite zero e dia em branco', () => {
    const result = validateCardForm({ ...filled, limit: '0', dueDay: '' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.limit).toBe('O valor deve ser maior que zero.');
    expect(result.errors.dueDay).toBe('Dia entre 1 e 31.');
  });

  it('ida e volta: cartão → formulário → mesmo CardInput', () => {
    const card: Card = {
      id: 'c1',
      nickname: 'Aurora',
      bank: 'Banco Aurora',
      brand: 'visa',
      last4: '4821',
      limit: 1_234_567,
      closingDay: 3,
      dueDay: 10,
      theme: 'black',
      texture: 'carbon',
    };
    const result = validateCardForm(cardToFormValues(card));
    expect(result).toEqual({ ok: true, input: { ...card, id: undefined } });
  });
});

describe('previewFromForm', () => {
  it('preenche o que falta com exemplos e só mostra os dígitos digitados', () => {
    const preview = previewFromForm({ ...EMPTY_CARD_FORM, last4: '4a8', limit: 'x', closingDay: '99' });
    expect(preview).toMatchObject({ nickname: 'Meu cartão', bank: 'Seu banco', last4: '48••', limit: 0 });
    expect(preview.closingDay).toBe(0);
    expect(previewFromForm(filled)).toMatchObject({ last4: '1234', limit: 500050, closingDay: 25, dueDay: 5 });
  });
});

describe('wallet', () => {
  it('wrapIndex dá a volta nos dois sentidos', () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
    expect(wrapIndex(3, 0)).toBe(0);
  });

  it('stackDepth: o ativo na frente, dois atrás, o resto escondido', () => {
    expect([0, 1, 2, 3].map((i) => stackDepth(i, 1, 4))).toEqual([
      { depth: 3, visible: false },
      { depth: 0, visible: true },
      { depth: 1, visible: true },
      { depth: 2, visible: true },
    ]);
  });

  it('limitColor vai de verde a vermelho passando por amarelo e laranja, só com tokens', () => {
    expect(limitColor(1)).toBe('var(--success)');
    expect(limitColor(0.7)).toBe('var(--success)');
    expect(limitColor(0.4)).toBe('var(--warning)');
    expect(limitColor(0.2)).toBe('var(--brand-500)');
    expect(limitColor(0.05)).toBe('var(--danger)');
    expect(limitColor(0)).toBe('var(--danger)');
    expect(limitColor(-0.3)).toBe('var(--danger)');
    expect(limitColor(0.5)).toBe('color-mix(in oklab, var(--success) 50%, var(--warning))');
    expect(limitColor(0.3)).toBe('color-mix(in oklab, var(--warning) 50%, var(--brand-500))');
    for (let r = 0; r <= 1; r += 0.01) expect(limitColor(r)).not.toMatch(/#|rgb|hsl/);
  });
});

const tx = (id: string, date: string, amount: number, categoryId = 'food'): Transaction => ({
  id,
  kind: 'variable',
  amount,
  date,
  description: id,
  categoryId,
  tagIds: [],
  paymentMethod: 'credit',
  cardId: 'c1',
  status: 'pending',
});

describe('fatura', () => {
  it('groupByDay agrupa datas seguidas e soma', () => {
    const groups = groupByDay([tx('a', '2026-12-09', 100), tx('b', '2026-12-09', 50), tx('c', '2026-12-01', 7)]);
    expect(groups.map((g) => [g.date, g.total, g.transactions.length])).toEqual([
      ['2026-12-09', 150, 2],
      ['2026-12-01', 7, 1],
    ]);
  });

  it('spendingByCategory soma por categoria, maior primeiro, e nomeia a que sumiu', () => {
    const slices = spendingByCategory(
      [tx('a', '2026-12-09', 100, 'food'), tx('b', '2026-12-08', 300, 'fun'), tx('c', '2026-12-07', 50, 'food')],
      [{ id: 'food', name: 'Alimentação', color: '#111111' }],
    );
    expect(slices).toEqual([
      { categoryId: 'fun', name: 'Sem categoria', color: 'var(--text-muted)', total: 300 },
      { categoryId: 'food', name: 'Alimentação', color: '#111111', total: 150 },
    ]);
  });

  it('invoiceWindow: 3 anteriores + as a pagar antigas, a atual mesmo vazia e todas as futuras', () => {
    const inv = (month: string, status: Invoice['status'], total = 100): Invoice => ({
      cardId: 'c1',
      month,
      closingDate: `${month}-25`,
      dueDate: `${month}-28`,
      status,
      total,
      transactions: [],
    });
    const list = [
      inv('2026-05', 'overdue'),
      inv('2026-06', 'paid'),
      inv('2026-08', 'paid'),
      inv('2026-09', 'paid'),
      inv('2026-10', 'paid'),
      inv('2026-11', 'closed'),
      inv('2027-01', 'open'),
      inv('2027-02', 'open'),
    ];
    const current = inv('2026-12', 'open', 0);
    expect(invoiceWindow(list, current).map((i) => i.month)).toEqual([
      '2026-05',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });
});

describe('frozenWhileOpen (diálogo responsivo)', () => {
  it('com o diálogo aberto mantém o modo da abertura; fechado acompanha a tela', () => {
    expect(frozenWhileOpen(false, true, true)).toBe(false);
    expect(frozenWhileOpen(false, true, false)).toBe(true);
  });
});

describe('backCardSelectors', () => {
  it('um botão por cartão visível atrás do da frente, do mais próximo ao mais distante', () => {
    expect(backCardSelectors(4, 1)).toEqual([
      { index: 2, depth: 1 },
      { index: 3, depth: 2 },
    ]);
    expect(backCardSelectors(2, 1)).toEqual([{ index: 0, depth: 1 }]);
    expect(backCardSelectors(1, 0)).toEqual([]);
  });
});
