/**
 * Cores de dado do usuário (categorias e tags): paleta sugerida, validação do hex livre e a tinta do texto
 * que vai por cima da cor com contraste AA.
 */

/** Paleta sugerida: tons vivos que funcionam nos dois temas. São valores de DADO, não tokens de interface. */
export const SUGGESTED_COLORS = [
  '#FF5722',
  '#EF4444',
  '#F43F5E',
  '#EC4899',
  '#D946EF',
  '#A855F7',
  '#8B5CF6',
  '#6366F1',
  '#3B82F6',
  '#0EA5E9',
  '#06B6D4',
  '#14B8A6',
  '#10B981',
  '#22C55E',
  '#84CC16',
  '#EAB308',
  '#F59E0B',
  '#F97316',
  '#A16207',
  '#64748B',
] as const;

/** Aceita "#abc", "abc", "#aabbcc" ou "aabbcc" (com espaços em volta) e devolve "#AABBCC"; senão `null`. */
export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw.replace(/./g, (c) => c + c)}`.toUpperCase();
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw}`.toUpperCase();
  return null;
}

/** Luminância relativa (WCAG 2.x) de "#RRGGBB". */
export function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG entre duas cores "#RRGGBB" (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/*
 * Tinta pura (preto ou branco) porque só ela GARANTE AA em qualquer cor: o pior caso é ~4,58:1.
 * Com os tokens de texto (#0A0A0A / #F2F2F2) o pior caso cai para ~4,2:1 e algumas cores reprovariam.
 */
const INK_DARK = '#000000';
const INK_LIGHT = '#FFFFFF';

/** Cor do texto sobre a cor do dado: a que der mais contraste (sempre ≥ 4,5:1). */
export function readableInk(background: string): typeof INK_DARK | typeof INK_LIGHT {
  return contrastRatio(background, INK_DARK) >= contrastRatio(background, INK_LIGHT) ? INK_DARK : INK_LIGHT;
}

/** Superfícies dos dois temas (`--bg-surface` em tokens.css), só como referência de contraste. */
const SURFACE_LIGHT = '#FFFFFF';
const SURFACE_DARK = '#141414';

/** Tema em que a cor quase some na superfície (contraste < 1,5:1), ou `null` se ela aparece nos dois. */
export function fadingTheme(color: string): 'claro' | 'escuro' | null {
  if (contrastRatio(color, SURFACE_LIGHT) < 1.5) return 'claro';
  if (contrastRatio(color, SURFACE_DARK) < 1.5) return 'escuro';
  return null;
}
