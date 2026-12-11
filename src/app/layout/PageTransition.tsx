import { AnimatePresence, motion } from 'motion/react';
import { useLocation, useOutlet } from 'react-router';

import { easeOut } from '@/components/ui';

/**
 * Troca de página (§6): fade + slide de 12px, 250ms. A rota é a chave do AnimatePresence;
 * `useOutlet` congela a página que está saindo enquanto ela anima.
 * Com animações reduzidas o MotionConfig tira o deslocamento e fica só o fade.
 */
export function PageTransition() {
  const location = useLocation();
  const outlet = useOutlet();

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
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: easeOut } }}
        exit={{ opacity: 0, y: -8, transition: { duration: 0.15, ease: 'easeIn' } }}
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
}
