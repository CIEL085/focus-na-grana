import { stagger, type Transition, type Variants } from 'motion/react';

/**
 * Presets de motion (§6): 150–400ms, springs, stagger de 40ms.
 * Com animações reduzidas, o <MotionConfig> do app corta deslocamento e escala e mantém só os fades.
 */
export const springs = {
  /** Botões, chips, indicadores de aba: resposta rápida, sem quicar. */
  snappy: { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 },
  /** Modais, drawers, sheets: entra com corpo e assenta. */
  sheet: { type: 'spring', stiffness: 340, damping: 34, mass: 0.9 },
  /** Elementos grandes de layout (sidebar, cards). */
  soft: { type: 'spring', stiffness: 260, damping: 30 },
} as const satisfies Record<string, Transition>;

/** Ease-out exponencial para fades e transições de página. */
export const easeOut = [0.16, 1, 0.3, 1] as const;

export const durations = {
  fast: 0.15,
  base: 0.25,
  slow: 0.4,
} as const;

/** Stagger de listas: o contêiner escalona os filhos em 40ms. */
export const staggerContainer: Variants = {
  hidden: {},
  visible: { transition: { delayChildren: stagger(0.04) } },
};

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: durations.base, ease: easeOut } },
};
