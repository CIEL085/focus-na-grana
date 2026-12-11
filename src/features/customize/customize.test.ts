import { describe, expect, it } from 'vitest';

import type { Category, Tag } from '@/types/entities';

import { CATEGORY_ICONS, iconFor, iconLabel, searchIcons } from './category-icons';
import { contrastRatio, fadingTheme, normalizeHex, readableInk, relativeLuminance, SUGGESTED_COLORS } from './color';
import {
  countTagUsage,
  groupTags,
  inOrder,
  moveId,
  tagToFormValues,
  usageText,
  validateCategoryForm,
  validateTagForm,
} from './customize-view';

const cat = (id: string, name: string, order: number): Category => ({
  id,
  name,
  color: '#FF5722',
  icon: 'Home',
  kind: 'expense',
  description: '',
  order,
  archived: false,
});

describe('normalizeHex', () => {
  it('aceita 3 ou 6 dígitos, com ou sem #, e devolve #RRGGBB maiúsculo', () => {
    expect(normalizeHex('#ff5722')).toBe('#FF5722');
    expect(normalizeHex('ff5722')).toBe('#FF5722');
    expect(normalizeHex(' #abc ')).toBe('#AABBCC');
    expect(normalizeHex('0f0')).toBe('#00FF00');
  });

  it('recusa o que não é hex', () => {
    for (const bad of ['', '#', '#12', '#1234', '#12345', '#GGGGGG', 'red', '#1234567', 'rgb(0,0,0)']) {
      expect(normalizeHex(bad)).toBeNull();
    }
  });
});

describe('contraste', () => {
  it('luminância e razão batem com a WCAG', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('escolhe texto escuro em cor clara e claro em cor escura', () => {
    expect(readableInk('#FACC15')).toBe('#000000');
    expect(readableInk('#FFFFFF')).toBe('#000000');
    expect(readableInk('#1E3A8A')).toBe('#FFFFFF');
    expect(readableInk('#000000')).toBe('#FFFFFF');
  });

  it('o texto escolhido passa AA (4,5:1) em qualquer cor', () => {
    const steps = [0, 51, 102, 119, 136, 153, 170, 204, 255];
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    const samples: string[] = [...SUGGESTED_COLORS];
    for (const r of steps) for (const g of steps) for (const b of steps) samples.push(`#${hex(r)}${hex(g)}${hex(b)}`);
    for (let v = 0; v < 256; v++) samples.push(`#${hex(v)}${hex(v)}${hex(v)}`);
    for (const color of samples) {
      expect(contrastRatio(color, readableInk(color))).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('avisa quando a cor quase some na superfície de um tema', () => {
    expect(fadingTheme('#FFFFFF')).toBe('claro');
    expect(fadingTheme('#F5F5F5')).toBe('claro');
    expect(fadingTheme('#141414')).toBe('escuro');
    expect(fadingTheme('#000000')).toBe('escuro');
    for (const color of SUGGESTED_COLORS) expect(fadingTheme(color)).toBeNull();
  });
});

describe('ícones', () => {
  it('lista curada com ~80 ícones de nomes únicos', () => {
    expect(CATEGORY_ICONS.length).toBeGreaterThanOrEqual(75);
    expect(new Set(CATEGORY_ICONS.map((o) => o.name)).size).toBe(CATEGORY_ICONS.length);
  });

  it('busca sem acento por rótulo, palavra-chave ou nome', () => {
    expect(searchIcons('saude').map((o) => o.name)).toContain('HeartPulse');
    expect(searchIcons('gasolina').map((o) => o.name)).toEqual(['Fuel']);
    expect(searchIcons('piggy').map((o) => o.name)).toEqual(['PiggyBank']);
    expect(searchIcons('pet animal').map((o) => o.name)).toEqual(['Dog', 'Cat', 'PawPrint']);
    expect(searchIcons('   ')).toHaveLength(CATEGORY_ICONS.length);
    expect(searchIcons('xyzzy')).toEqual([]);
  });

  it('nome desconhecido cai no genérico', () => {
    expect(iconFor('NaoExiste')).toBe(iconFor('CircleDot'));
    expect(iconLabel('Home')).toBe('Casa');
    expect(iconLabel('NaoExiste')).toBe('Outros');
  });
});

describe('formulários', () => {
  it('categoria válida vira input com texto aparado', () => {
    const result = validateCategoryForm({
      name: '  Pets ',
      kind: 'expense',
      color: '#FF5722',
      icon: 'PawPrint',
      description: ' ração ',
    });
    expect(result).toEqual({
      ok: true,
      input: { name: 'Pets', kind: 'expense', color: '#FF5722', icon: 'PawPrint', description: 'ração' },
    });
  });

  it('categoria sem nome ou com cor inválida mostra o erro no campo', () => {
    const result = validateCategoryForm({ name: ' ', kind: 'income', color: 'laranja', icon: 'Home', description: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.name).toBe('Informe o nome da categoria.');
      expect(result.errors.color).toMatch(/Cor inválida/);
    }
  });

  it('tag livre não leva categoryId; vinculada leva', () => {
    expect(validateTagForm({ name: 'feira', color: '#22C55E', categoryId: '' })).toEqual({
      ok: true,
      input: { name: 'feira', color: '#22C55E' },
    });
    expect(validateTagForm({ name: 'feira', color: '#22C55E', categoryId: 'c1' })).toEqual({
      ok: true,
      input: { name: 'feira', color: '#22C55E', categoryId: 'c1' },
    });
    const bad = validateTagForm({ name: '', color: '#22C55E', categoryId: '' });
    expect(bad.ok ? null : bad.errors.name).toBe('Informe o nome da tag.');
  });

  it('tag sem categoria vira categoryId vazio no formulário', () => {
    expect(tagToFormValues({ id: 't', name: 'x', color: '#000000' }).categoryId).toBe('');
  });
});

describe('reordenação por teclado', () => {
  const ids = ['a', 'b', 'c', 'd'];

  it('sobe e desce uma posição', () => {
    expect(moveId(ids, 'c', -1)).toEqual(['a', 'c', 'b', 'd']);
    expect(moveId(ids, 'a', 1)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('nas pontas ou com id desconhecido não muda nada', () => {
    expect(moveId(ids, 'a', -1)).toEqual(ids);
    expect(moveId(ids, 'd', 1)).toEqual(ids);
    expect(moveId(ids, 'z', 1)).toEqual(ids);
  });

  it('inOrder segue os ids e ignora os que sumiram', () => {
    const items = [cat('a', 'A', 0), cat('b', 'B', 1)];
    expect(inOrder(items, ['b', 'x', 'a']).map((c) => c.id)).toEqual(['b', 'a']);
  });
});

describe('tags', () => {
  it('conta o uso por tag', () => {
    const counts = countTagUsage([{ tagIds: ['t1', 't2'] }, { tagIds: ['t1'] }, { tagIds: [] }]);
    expect(counts.get('t1')).toBe(2);
    expect(counts.get('t2')).toBe(1);
    expect(counts.get('t3')).toBeUndefined();
  });

  it('agrupa por categoria na ordem delas e deixa as livres no fim', () => {
    const categories = [cat('c1', 'Alimentação', 0), cat('c2', 'Transporte', 1), cat('c3', 'Lazer', 2)];
    const tags: Tag[] = [
      { id: '1', name: 'uber', color: '#000000', categoryId: 'c2' },
      { id: '2', name: 'mercado', color: '#000000', categoryId: 'c1' },
      { id: '3', name: 'ifood', color: '#000000', categoryId: 'c1' },
      { id: '4', name: 'viagem', color: '#000000' },
      { id: '5', name: 'órfã', color: '#000000', categoryId: 'sumiu' },
    ];
    const groups = groupTags(tags, categories);
    expect(groups.map((g) => g.category?.id ?? null)).toEqual(['c1', 'c2', null]);
    expect(groups[0]?.tags.map((t) => t.name)).toEqual(['ifood', 'mercado']);
    expect(groups[2]?.tags.map((t) => t.name)).toEqual(['órfã', 'viagem']);
  });

  it('texto de uso no singular e plural', () => {
    expect(usageText(0)).toBe('Sem uso ainda');
    expect(usageText(1)).toBe('1 lançamento');
    expect(usageText(7)).toBe('7 lançamentos');
  });
});
