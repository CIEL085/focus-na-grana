import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * O tailwind-merge precisa conhecer as classes dos tokens para não descartá-las por engano
 * (ex.: `shadow-glow` e `shadow-card` são sombras, `rounded-card` é raio, `text-on-brand` é cor).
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
        'base',
        'surface',
        'elevated',
        'border',
        'primary',
        'muted',
        'success',
        'warning',
        'danger',
        'info',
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
