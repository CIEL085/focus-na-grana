import { motion } from 'motion/react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

/**
 * Brilho laranja muito sutil no topo do conteúdo (§6, "Fundo"). Só decorativo.
 * Deriva devagar; com animações reduzidas fica parado. Mais discreto no tema claro.
 */
export function AmbientGradient() {
  const reduced = useReducedMotionEffective();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 overflow-hidden">
      <motion.div
        className="absolute -inset-x-1/4 top-0 h-full opacity-60 dark:opacity-100"
        style={{
          background:
            'radial-gradient(42% 70% at 22% 0%, color-mix(in oklab, var(--brand-500) 13%, transparent), transparent 72%),' +
            'radial-gradient(36% 60% at 78% 0%, color-mix(in oklab, var(--brand-400) 8%, transparent), transparent 70%)',
        }}
        {...(reduced
          ? {}
          : {
              animate: { x: ['-4%', '4%'], opacity: [0.85, 1] },
              transition: { duration: 18, repeat: Infinity, repeatType: 'mirror' as const, ease: 'easeInOut' },
            })}
      />
    </div>
  );
}
