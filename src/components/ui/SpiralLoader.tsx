import { cva, type VariantProps } from 'class-variance-authority';
import { motion } from 'motion/react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { BrandMark } from './BrandMark';
import { cn } from './cn';

const loaderVariants = cva('inline-flex shrink-0 items-center justify-center', {
  variants: {
    size: {
      xs: 'size-4',
      sm: 'size-5',
      md: 'size-8',
      lg: 'size-12',
      xl: 'size-16',
    },
    tone: {
      brand: 'text-brand-500',
      current: 'text-current',
      muted: 'text-muted',
    },
  },
  defaultVariants: { size: 'md', tone: 'brand' },
});

interface SpiralLoaderProps extends VariantProps<typeof loaderVariants> {
  className?: string;
  /** Texto para leitores de tela. Passe `null` quando o loader for só decorativo (ex.: dentro de um botão). */
  label?: string | null;
}

/** Espiral de 4 pás girando (§2.3). Com animações reduzidas, pulsa em vez de girar. */
export function SpiralLoader({ size, tone, className, label = 'Carregando' }: SpiralLoaderProps) {
  const reduced = useReducedMotionEffective();
  return (
    <span
      role={label ? 'status' : undefined}
      aria-hidden={label ? undefined : true}
      className={cn(loaderVariants({ size, tone }), className)}
    >
      <motion.span
        className="block size-full"
        animate={reduced ? { opacity: [1, 0.45, 1] } : { rotate: 360 }}
        transition={
          reduced
            ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 1.1, repeat: Infinity, ease: 'linear' }
        }
      >
        <BrandMark className="size-full" />
      </motion.span>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
