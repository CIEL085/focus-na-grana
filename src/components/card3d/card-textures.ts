/**
 * Arte do cartão 3D: fundo de cada textura, cor de cada tema, chip, tarja e reflexo.
 *
 * EXCEÇÃO À REGRA DE TOKENS (docs/CONTRATOS.md): as cores daqui são a ARTE impressa no cartão, não cor de
 * interface. Elas não mudam com o tema do app e ficam SÓ neste arquivo. Nenhum outro componente pode usar hex/rgb.
 *
 * Para trocar uma textura CSS por imagem (PNG/WebP do Codex), importe o arquivo e preencha `image`:
 * o componente não muda. Cada textura diz a cor da tinta (`ink`) que passa AA (≥ 4,5:1) no ponto mais
 * claro (tinta clara) ou mais escuro (tinta escura) do fundo; o valor ao lado de cada uma é esse pior caso.
 */
import focusOrange from '@/assets/cards/texture-laranja-focus.webp';
import textureBlack from '@/assets/cards/texture-black.webp';
import textureBrushedMetal from '@/assets/cards/texture-brushed-metal.webp';
import textureCarbon from '@/assets/cards/texture-carbon.webp';
import textureHolographic from '@/assets/cards/texture-holographic.webp';
import textureOcean from '@/assets/cards/texture-gradient-ocean.webp';
import textureSunset from '@/assets/cards/texture-gradient-sunset.webp';
import textureForest from '@/assets/cards/texture-gradient-forest.webp';
import textureViolet from '@/assets/cards/texture-gradient-violet.webp';
import type { CardBrand, CardTexture, CardTheme } from '@/types/entities';

export type CardInk = 'light' | 'dark';

export interface CardTextureArt {
  label: string;
  /** Fundo CSS (gradientes). Com `image`, fica por baixo da imagem enquanto ela carrega. */
  background: string;
  image?: string;
  ink: CardInk;
}

/**
 * As imagens do Codex foram ajustadas no WebP (escurecidas/clareadas) para o texto ficar com pelo menos 4,6:1 em
 * 99,5% dos pontos da textura; o gradiente CSS fica por baixo enquanto a imagem carrega.
 */
export const CARD_TEXTURES: Record<CardTexture, CardTextureArt> = {
  // Laranja #F4511E no ponto mais claro × tinta #140703: 6,1:1
  'focus-orange': { label: 'Laranja Focus', background: '#f4511e', image: focusOrange, ink: 'dark' },
  // #2a2a2a × #f5f5f5: 12,6:1
  black: {
    label: 'Black',
    background: 'radial-gradient(120% 90% at 15% 10%, #2a2a2a 0%, #121212 55%, #050505 100%)',
    image: textureBlack,
    ink: 'light',
  },
  // #d6dbe0 (mais claro) × #141414: 13,4:1
  'brushed-metal': {
    label: 'Metal escovado',
    background: [
      'repeating-linear-gradient(90deg, rgb(255 255 255 / 0.07) 0 1px, rgb(0 0 0 / 0.04) 1px 3px)',
      'linear-gradient(135deg, #d6dbe0 0%, #b4bac2 40%, #c9ced4 60%, #9aa1aa 100%)',
    ].join(', '),
    image: textureBrushedMetal,
    ink: 'dark',
  },
  // #333333 × #f5f5f5: 11,0:1
  carbon: {
    label: 'Fibra de carbono',
    background: [
      'linear-gradient(135deg, rgb(255 255 255 / 0.06) 0%, transparent 45%)',
      'repeating-linear-gradient(45deg, #1c1c1c 0 6px, #262626 6px 12px)',
      'repeating-linear-gradient(-45deg, #333333 0 6px, #161616 6px 12px)',
    ].join(', '),
    image: textureCarbon,
    ink: 'light',
  },
  // #b9c2ff (mais escuro) × #111111: 11,2:1
  holographic: {
    label: 'Holográfico',
    background: [
      'linear-gradient(115deg, rgb(255 255 255 / 0.35) 0%, transparent 40%, rgb(255 255 255 / 0.25) 70%, transparent 100%)',
      'linear-gradient(135deg, #ffd6f0 0%, #d4f5ff 30%, #e6dcff 55%, #fff3c4 80%, #b9c2ff 100%)',
    ].join(', '),
    image: textureHolographic,
    ink: 'dark',
  },
  // #0f766e (mais claro) × #ffffff: 5,5:1
  'gradient-ocean': {
    label: 'Oceano',
    background: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 45%, #0f766e 100%)',
    image: textureOcean,
    ink: 'light',
  },
  // #be123c (mais claro) × #ffffff: 6,2:1
  'gradient-sunset': {
    label: 'Pôr do sol',
    background: 'linear-gradient(135deg, #9a3412 0%, #be123c 55%, #6b21a8 100%)',
    image: textureSunset,
    ink: 'light',
  },
  // #15803d (mais claro) × #ffffff: 5,0:1
  'gradient-forest': {
    label: 'Floresta',
    background: 'linear-gradient(135deg, #14532d 0%, #15803d 55%, #065f46 100%)',
    image: textureForest,
    ink: 'light',
  },
  // #7c3aed (mais claro) × #ffffff: 5,7:1
  'gradient-violet': {
    label: 'Violeta',
    background: 'linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #7c3aed 100%)',
    image: textureViolet,
    ink: 'light',
  },
};

/** Tinta do texto sobre o cartão (sempre opaca, para manter o AA), do ícone (`muted`) e o relevo dos números. */
export const CARD_INK: Record<CardInk, { color: string; muted: string; emboss: string }> = {
  light: {
    color: '#f5f5f5',
    muted: 'rgb(245 245 245 / 0.86)',
    emboss: '0 -1px 0 rgb(0 0 0 / 0.55), 0 1px 0 rgb(255 255 255 / 0.25), 0 2px 3px rgb(0 0 0 / 0.35)',
  },
  dark: {
    color: '#140703',
    muted: 'rgb(20 7 3 / 0.84)',
    emboss: '0 1px 0 rgb(255 255 255 / 0.45), 0 -1px 0 rgb(0 0 0 / 0.25)',
  },
};

/** Tema = cor de destaque do cartão (brilho colorido embaixo dele e marcador nas listas). */
export const CARD_THEMES: Record<CardTheme, { label: string; color: string }> = {
  orange: { label: 'Laranja', color: '#ff5722' },
  black: { label: 'Preto', color: '#3f3f46' },
  blue: { label: 'Azul', color: '#3b82f6' },
  green: { label: 'Verde', color: '#22c55e' },
  purple: { label: 'Roxo', color: '#8b5cf6' },
  silver: { label: 'Prata', color: '#a1a1aa' },
};

/** Bandeira só como texto neutro: nada de logotipo de marca real. */
export const CARD_BRANDS: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'Amex',
  hipercard: 'Hipercard',
  other: 'Crédito',
};

const CARD_CHIP_BACKGROUND = [
  'linear-gradient(90deg, transparent 32%, rgb(0 0 0 / 0.22) 32% 34%, transparent 34% 66%, rgb(0 0 0 / 0.22) 66% 68%, transparent 68%)',
  'linear-gradient(0deg, transparent 46%, rgb(0 0 0 / 0.22) 46% 54%, transparent 54%)',
  'linear-gradient(135deg, #f7e7a1 0%, #d4af37 40%, #b8892a 60%, #f1d98a 100%)',
].join(', ');

/** Chip metálico dourado com as trilhas de contato. */
export const CARD_CHIP_STYLE = { background: CARD_CHIP_BACKGROUND, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.18)' };

/** Tarja magnética do verso. */
export const CARD_STRIPE_BACKGROUND = 'linear-gradient(180deg, #111111 0%, #262626 50%, #111111 100%)';

/** Reflexo de luz que segue o cursor (`x`/`y` em %). */
export function cardGlare(x: number, y: number): string {
  return `radial-gradient(circle at ${x}% ${y}%, rgb(255 255 255 / 0.32) 0%, rgb(255 255 255 / 0.08) 35%, transparent 60%)`;
}

/** Brilho colorido do tema embaixo do cartão (o contorno de sombra vem do token `shadow-elevated`). */
export function cardThemeGlow(theme: CardTheme): string {
  return `0 18px 40px -12px ${CARD_THEMES[theme].color}`;
}
