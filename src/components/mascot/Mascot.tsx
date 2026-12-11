import { AnimatePresence, motion, useAnimationControls } from 'motion/react';
import { useEffect, useRef } from 'react';

import { cn, durations, easeOut } from '@/components/ui';
import type { MascotState } from '@/types';

import { FOX_POSES } from './fox-poses';

interface MascotProps {
  state: MascotState;
  reduced: boolean;
  /** `avatar`: recorte circular do rosto (celular). */
  variant?: 'full' | 'avatar';
  /** Muda a cada clique: dispara o pulinho. */
  hopSignal?: number;
  className?: string;
}

/**
 * Fox animado: idle respira e flutua em loop; ao trocar de estado faz squash & stretch com crossfade
 * da imagem; `hopSignal` dá o pulinho do clique. A imagem é decorativa: o botão pai leva o rótulo. Com animação reduzida: sem loops, troca direta.
 */
export function Mascot({ state, reduced, variant = 'full', hopSignal = 0, className }: MascotProps) {
  const controls = useAnimationControls();
  const previous = useRef(state);
  const lastHop = useRef(hopSignal);

  useEffect(() => {
    if (previous.current === state) return;
    previous.current = state;
    if (reduced) return;
    void controls.start({
      scaleX: [1, 1.12, 0.95, 1],
      scaleY: [1, 0.88, 1.06, 1],
      transition: { duration: durations.slow, ease: easeOut },
    });
  }, [state, reduced, controls]);

  useEffect(() => {
    if (lastHop.current === hopSignal) return;
    lastHop.current = hopSignal;
    if (reduced) return;
    void controls.start({ y: [0, -16, 0], transition: { duration: durations.base + 0.1, ease: easeOut } });
  }, [hopSignal, reduced, controls]);

  const loop = !reduced && state === 'idle' && variant === 'full';

  return (
    <motion.div
      className={cn('relative size-full', className)}
      animate={loop ? { y: [0, -6, 0], scale: [1, 1.015, 1] } : { y: 0, scale: 1 }}
      transition={loop ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' } : { duration: durations.fast }}
    >
      <motion.div className="relative size-full origin-bottom" animate={controls}>
        <AnimatePresence initial={false}>
          <motion.img
            key={state}
            src={FOX_POSES[state]}
            alt=""
            width={512}
            height={512}
            decoding="async"
            draggable={false}
            className={cn(
              'absolute inset-0 size-full select-none',
              variant === 'full' ? 'object-contain drop-shadow-xl' : 'scale-[2.1] object-cover object-[47%_28%]',
            )}
            {...(variant === 'avatar' ? { style: { transformOrigin: '47% 30%' } } : {})}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : durations.base }}
          />
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
