export type ShortcutAction = 'open-search' | 'close-search' | 'open-quick-add' | 'collapse-sidebar';

export interface ShortcutKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

export interface ShortcutContext {
  /** Foco num campo de texto (input, textarea, select, contenteditable). */
  typing: boolean;
  /** A busca global está aberta. */
  searchOpen: boolean;
  /** Há alguma sobreposição aberta (diálogo, folha, menu, listbox de select), inclusive a própria busca. */
  overlayOpen: boolean;
}

/** Seletor das sobreposições que têm teclado próprio: com uma delas aberta, os atalhos globais param. */
export const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/**
 * Atalhos globais do layout: Ctrl/⌘ K abre ou fecha a busca, "/" abre a busca, N abre o lançamento rápido,
 * Esc recolhe a sidebar flutuante do tablet. Com outra sobreposição aberta nada dispara: Ctrl/⌘ K só fecha
 * a própria busca, e menus/listboxes ficam com o teclado deles (typeahead do N, por exemplo).
 */
export function resolveShortcut(event: ShortcutKey, ctx: ShortcutContext): ShortcutAction | null {
  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;

  if (modifier && key === 'k') {
    if (ctx.searchOpen) return 'close-search';
    return ctx.overlayOpen ? null : 'open-search';
  }
  if (ctx.overlayOpen) return null;
  if (key === 'escape') return 'collapse-sidebar';
  if (modifier || event.altKey || ctx.typing) return null;
  if (key === '/') return 'open-search';
  if (key === 'n') return 'open-quick-add';
  return null;
}
