import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

import { springs } from '@/components/ui';

const CHAR_MS = 28;

/** Efeito máquina de escrever. Remonte com `key` para reiniciar; com `instant` o texto vem inteiro. */
function Typed({ text, instant }: { text: string; instant: boolean }) {
  const [count, setCount] = useState(instant ? text.length : 0);

  useEffect(() => {
    if (instant) return;
    const timer = setInterval(() => {
      setCount((c) => {
        if (c >= text.length) clearInterval(timer);
        return Math.min(c + 1, text.length);
      });
    }, CHAR_MS);
    return () => {
      clearInterval(timer);
    };
  }, [text, instant]);

  // O espaço invisível reserva a altura final: o balão não "cresce" enquanto digita
  return (
    <span aria-hidden>
      {text.slice(0, count)}
      <span className="invisible">{text.slice(count)}</span>
    </span>
  );
}

interface SpeechBubbleProps {
  text: string;
  /** Muda a cada nova dica (reinicia a digitação). */
  tipId: number;
  open: boolean;
  reduced: boolean;
}

/**
 * Balão do Fox (desktop/tablet): posicione dentro de um contêiner `relative`. A região `aria-live`
 * fica sempre montada e recebe a frase inteira de uma vez; a digitação visual é ignorada pelo leitor de tela.
 */
export function SpeechBubble({ text, tipId, open, reduced }: SpeechBubbleProps) {
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {open ? text : ''}
      </p>
      <AnimatePresence>
        {open && text !== '' ? (
          <motion.div
            key={tipId}
            className="border-border bg-elevated text-primary shadow-elevated pointer-events-none absolute right-2 bottom-full mb-1 w-64 origin-bottom-right rounded-card border px-4 py-3 text-sm leading-relaxed"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={reduced ? { duration: 0.15 } : springs.snappy}
          >
            <Typed text={text} instant={reduced} />
            <span
              aria-hidden
              className="border-border bg-elevated absolute -bottom-1.5 right-8 size-3 rotate-45 border-r border-b"
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
