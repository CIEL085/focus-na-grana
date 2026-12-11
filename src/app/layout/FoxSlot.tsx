import { motion } from 'motion/react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { useReducedMotionEffective, useUiPreferences } from '@/stores/ui-preferences';

/**
 * Lugar fixo do Fox. Por enquanto mostra a pose `idle`; o <Mascot/> com reações e balão de dica
 * entra aqui na Etapa 2. Some quando o mascote está desligado nas preferências.
 * Desktop/tablet: canto inferior direito. Celular: avatar pequeno acima da barra inferior.
 */
export function FoxSlot() {
  const enabled = useUiPreferences((s) => s.mascotEnabled);
  const reduced = useReducedMotionEffective();
  if (!enabled) return null;

  return (
    <>
      <motion.div
        className="pointer-events-none fixed right-4 bottom-4 z-20 hidden size-28 sm:block lg:right-6 lg:bottom-6"
        {...(reduced ? {} : { animate: { y: [0, -6, 0], scale: [1, 1.015, 1] } })}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <img
          src={FOX_POSES.idle}
          alt="Fox, o mascote"
          width={112}
          height={112}
          decoding="async"
          className="size-full object-contain drop-shadow-xl"
        />
      </motion.div>

      <div className="border-border bg-surface shadow-card pointer-events-none fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] left-4 z-30 size-12 overflow-hidden rounded-full border sm:hidden">
        <img
          src={FOX_POSES.idle}
          alt="Fox, o mascote"
          width={48}
          height={48}
          decoding="async"
          className="size-full scale-[2.1] object-cover object-[47%_28%]"
          style={{ transformOrigin: '47% 30%' }}
        />
      </div>
    </>
  );
}
