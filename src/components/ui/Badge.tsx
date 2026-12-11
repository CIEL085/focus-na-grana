import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from './cn';

/*
 * Texto de status usa os tokens *-text (AA nos dois temas sobre fundo tingido de 12%).
 * O fundo tingido fica em 12% para não sair da faixa validada; o ponto usa a cor cheia.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2.5 py-0.5 text-xs font-medium',
  {
    variants: {
      tone: {
        neutral: 'bg-primary/8 text-primary',
        brand: 'bg-brand-500/14 text-primary',
        success: 'bg-success/12 text-success-text',
        warning: 'bg-warning/12 text-warning-text',
        danger: 'bg-danger/12 text-danger-text',
        info: 'bg-info/12 text-info-text',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

const dotTone = {
  neutral: 'bg-muted',
  brand: 'bg-brand-500',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
} as const;

interface BadgeProps extends ComponentProps<'span'>, VariantProps<typeof badgeVariants> {
  /** Mostra o ponto colorido antes do texto (padrão: true quando há tom). */
  dot?: boolean;
}

export function Badge({ className, tone, dot, children, ...props }: BadgeProps) {
  const toneKey = tone ?? 'neutral';
  const showDot = dot ?? toneKey !== 'neutral';
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {showDot ? <span aria-hidden className={cn('size-1.5 rounded-full', dotTone[toneKey])} /> : null}
      {children}
    </span>
  );
}
