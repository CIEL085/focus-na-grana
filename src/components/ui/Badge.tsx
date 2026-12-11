import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from './cn';

/*
 * As cores de status do tema claro (success/warning/info) não passam 4,5:1 em texto pequeno.
 * Por isso o texto do badge é sempre text-primary e a cor vem do fundo tingido + ponto.
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2.5 py-0.5 text-xs font-medium text-primary',
  {
    variants: {
      tone: {
        neutral: 'bg-primary/8',
        brand: 'bg-brand-500/14',
        success: 'bg-success/14',
        warning: 'bg-warning/18',
        danger: 'bg-danger/14',
        info: 'bg-info/14',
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
