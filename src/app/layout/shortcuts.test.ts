import { describe, expect, it } from 'vitest';

import { resolveShortcut, type ShortcutContext, type ShortcutKey } from './shortcuts';

function press(key: string, mods: Partial<Omit<ShortcutKey, 'key'>> = {}): ShortcutKey {
  return { key, ctrlKey: false, metaKey: false, altKey: false, ...mods };
}

const idle: ShortcutContext = { typing: false, searchOpen: false, overlayOpen: false };

describe('resolveShortcut', () => {
  it('sem sobreposição: Ctrl/⌘ K e "/" abrem a busca, N abre o lançamento, Esc recolhe a sidebar', () => {
    expect(resolveShortcut(press('k', { ctrlKey: true }), idle)).toBe('open-search');
    expect(resolveShortcut(press('K', { metaKey: true }), idle)).toBe('open-search');
    expect(resolveShortcut(press('/'), idle)).toBe('open-search');
    expect(resolveShortcut(press('n'), idle)).toBe('open-quick-add');
    expect(resolveShortcut(press('Escape'), idle)).toBe('collapse-sidebar');
  });

  it('Ctrl/⌘ K com a busca aberta fecha a própria busca', () => {
    const ctx = { typing: true, searchOpen: true, overlayOpen: true };
    expect(resolveShortcut(press('k', { ctrlKey: true }), ctx)).toBe('close-search');
  });

  it('com o lançamento rápido (ou outro diálogo) aberto, Ctrl/⌘ K não abre a busca por cima', () => {
    const ctx = { typing: false, searchOpen: false, overlayOpen: true };
    expect(resolveShortcut(press('k', { ctrlKey: true }), ctx)).toBeNull();
  });

  it('com um menu ou listbox aberto, N e "/" ficam com o teclado do menu', () => {
    const ctx = { typing: false, searchOpen: false, overlayOpen: true };
    expect(resolveShortcut(press('n'), ctx)).toBeNull();
    expect(resolveShortcut(press('/'), ctx)).toBeNull();
    expect(resolveShortcut(press('Escape'), ctx)).toBeNull();
  });

  it('digitando num campo, N e "/" são texto', () => {
    const ctx = { ...idle, typing: true };
    expect(resolveShortcut(press('n'), ctx)).toBeNull();
    expect(resolveShortcut(press('/'), ctx)).toBeNull();
    expect(resolveShortcut(press('k', { ctrlKey: true }), ctx)).toBe('open-search');
  });

  it('ignora N com modificadores', () => {
    expect(resolveShortcut(press('n', { ctrlKey: true }), idle)).toBeNull();
    expect(resolveShortcut(press('n', { altKey: true }), idle)).toBeNull();
  });
});
