import { motion } from 'motion/react';
import { Progress } from 'radix-ui';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { cn } from './cn';
import { durations, easeOut } from './motion';

export type ProgressTone = 'brand' | 'success' | 'warning' | 'danger' | 'info';

const progressToneClasses: Record<ProgressTone, string> = {
  brand: 'bg-brand-500',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
};

interface ProgressBarProps {
  value: number;
  max?: number;
  tone?: ProgressTone;
  size?: 'sm' | 'md';
  /** Nome acessível (ex.: "Limite usado do cartão"). */
  label: string;
  /** Texto lido pelo leitor de tela no lugar da porcentagem (ex.: "R$ 1.200 de R$ 3.000"). */
  valueText?: string;
  /** Cor da barra em CSS (só a partir de tokens, ex.: `color-mix(...)` de `var(--success)`); substitui `tone`. */
  color?: string;
  className?: string;
}

/** Barra de progresso animada. Valores acima do máximo ficam cheios (a cor conta o estouro). */
export function ProgressBar({
  value,
  max = 100,
  tone = 'brand',
  size = 'md',
  label,
  valueText,
  color,
  className,
}: ProgressBarProps) {
  const reduced = useReducedMotionEffective();
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const ratio = clamped / safeMax;

  return (
    <Progress.Root
      value={clamped}
      max={safeMax}
      aria-label={label}
      getValueLabel={(v, m) => valueText ?? `${Math.round((v / m) * 100)}%`}
      className={cn(
        'bg-primary/8 relative w-full overflow-hidden rounded-full',
        size === 'sm' ? 'h-1.5' : 'h-2.5',
        className,
      )}
    >
      <Progress.Indicator asChild>
        <motion.div
          className={cn('h-full w-full origin-left rounded-full', color ? null : progressToneClasses[tone])}
          style={color ? { backgroundColor: color } : {}}
          initial={{ scaleX: reduced ? ratio : 0 }}
          animate={{ scaleX: ratio }}
          transition={reduced ? { duration: 0 } : { duration: durations.slow, ease: easeOut }}
        />
      </Progress.Indicator>
    </Progress.Root>
  );
}
