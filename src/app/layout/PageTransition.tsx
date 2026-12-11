import { AnimatePresence, motion } from 'motion/react';
import { useLocation, useOutlet } from 'react-router';

import { durations, easeOut } from '@/components/ui';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

/**
 * Troca de página (§6): fade + slide de 12px, 250ms. A rota é a chave do AnimatePresence;
 * `useOutlet` congela a página que está saindo enquanto ela anima.
 * Com animações reduzidas (sistema ou app) não há deslocamento, só o fade. Como o componente
 * re-renderiza ao trocar a preferência, a página já montada também sai sem deslocamento.
 */
export function PageTransition() {
  const location = useLocation();
  const outlet = useOutlet();
  const reduced = useReducedMotionEffective();

  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={() => {
        window.scrollTo({ top: 0 });
      }}
    >
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: reduced ? 0 : 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: durations.base, ease: easeOut } }}
        exit={{ opacity: 0, y: reduced ? 0 : -8, transition: { duration: durations.fast, ease: 'easeIn' } }}
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
}
