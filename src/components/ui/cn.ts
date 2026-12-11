import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * O tailwind-merge precisa conhecer as classes dos tokens para não descartá-las por engano
 * (ex.: `shadow-glow` e `shadow-card` são sombras, `rounded-card` é raio, `text-on-brand` é cor).
 * O fundo da página é `canvas`, não `base`: `text-base` é tamanho de fonte e não pode virar cor.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        'brand-200',
        'brand-400',
        'brand-500',
        'brand-600',
        'brand-text',
        'on-brand',
        'canvas',
        'surface',
        'elevated',
        'border',
        'primary',
        'muted',
        'success',
        'warning',
        'danger',
        'info',
        'success-text',
        'warning-text',
        'danger-text',
        'info-text',
        'border-control',
        'scrim',
      ],
      radius: ['card', 'input', 'chip'],
      shadow: ['card', 'elevated', 'glow'],
      font: ['display'],
    },
  },
});

/** Junta classes condicionais e resolve conflitos do Tailwind (a última vence). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
