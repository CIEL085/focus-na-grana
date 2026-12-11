import { motion } from 'motion/react';
import type { ComponentProps } from 'react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { cn } from './cn';

/**
 * Bloco de carregamento com shimmer. É decorativo (aria-hidden): marque o contêiner que carrega
 * com aria-busy ou use um SpiralLoader com label para leitores de tela.
 */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  const reduced = useReducedMotionEffective();
  return (
    <div aria-hidden className={cn('bg-primary/7 relative overflow-hidden rounded-input', className)} {...props}>
      {reduced ? null : (
        <motion.div
          className="via-primary/8 absolute inset-0 bg-linear-to-r from-transparent to-transparent"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.2 }}
        />
      )}
    </div>
  );
}
