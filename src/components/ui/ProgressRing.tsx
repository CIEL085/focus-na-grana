import { motion } from 'motion/react';
import type { ReactNode } from 'react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { cn } from './cn';
import { durations, easeOut } from './motion';

const strokeTone = {
  brand: 'stroke-brand-500',
  success: 'stroke-success',
  warning: 'stroke-warning',
  danger: 'stroke-danger',
  info: 'stroke-info',
} as const;

interface ProgressRingProps {
  value: number;
  max?: number;
  /** Diâmetro em px. */
  size?: number;
  /** Espessura do anel em px. */
  thickness?: number;
  tone?: keyof typeof strokeTone;
  /** Nome acessível (ex.: "Progresso da meta Viagem"). */
  label: string;
  valueText?: string;
  /** Conteúdo no centro (ex.: porcentagem com CountUp). */
  children?: ReactNode;
  className?: string;
}

/** Anel de progresso animado (metas, score). */
export function ProgressRing({
  value,
  max = 100,
  size = 96,
  thickness = 8,
  tone = 'brand',
  label,
  valueText,
  children,
  className,
}: ProgressRingProps) {
  const reduced = useReducedMotionEffective();
  const safeMax = max > 0 ? max : 1;
  const ratio = Math.min(Math.max(value, 0), safeMax) / safeMax;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.min(Math.max(value, 0), safeMax)}
      aria-valuetext={valueText ?? `${Math.round(ratio * 100)}%`}
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className="stroke-primary/8"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          className={strokeTone[tone]}
          initial={{ strokeDashoffset: reduced ? offset : circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={reduced ? { duration: 0 } : { duration: durations.slow, ease: easeOut }}
        />
      </svg>
      {children ? <div className="absolute inset-0 flex items-center justify-center">{children}</div> : null}
    </div>
  );
}
