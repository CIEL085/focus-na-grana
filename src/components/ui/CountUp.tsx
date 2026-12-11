import { animate } from 'motion/react';
import { useLayoutEffect, useRef } from 'react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { cn } from './cn';
import { durations, easeOut } from './motion';

interface CountUpProps {
  value: number;
  /**
   * Formata o número exibido. Para dinheiro passe o formatador de src/lib (o valor chega em centavos).
   * Este componente nunca formata moeda sozinho.
   */
  format: (value: number) => string;
  /** Valor de onde a primeira animação parte. Padrão: 0. */
  from?: number;
  /** Duração em segundos (§6: 150–400ms). Padrão: 0,4s. */
  duration?: number;
  /** Arredonda os valores intermediários (padrão: true, ideal para centavos). */
  round?: boolean;
  className?: string;
}

/** Número que conta animado até o valor. Ao mudar o valor, conta a partir do anterior. */
export function CountUp({ value, format, from = 0, duration = durations.slow, round = true, className }: CountUpProps) {
  const reduced = useReducedMotionEffective();
  const nodeRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef(from);
  const formatRef = useRef(format);

  // Trocar só o formato (ex.: inteiro → %) reformata o número visível, inclusive com a contagem parada
  useLayoutEffect(() => {
    formatRef.current = format;
    const node = nodeRef.current;
    if (node) node.textContent = format(round ? Math.round(currentRef.current) : currentRef.current);
  }, [format, round]);

  // Layout effect: o texto inicial aparece já na primeira pintura (o span não tem filhos do React)
  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const render = (v: number) => {
      node.textContent = formatRef.current(round ? Math.round(v) : v);
    };

    render(currentRef.current);
    if (reduced) {
      currentRef.current = value;
      render(value);
      return;
    }

    const controls = animate(currentRef.current, value, {
      duration,
      ease: easeOut,
      onUpdate: (v) => {
        currentRef.current = v;
        render(v);
      },
    });
    return () => {
      controls.stop();
    };
  }, [value, duration, round, reduced]);

  return (
    <span className={cn('tabular', className)}>
      <span ref={nodeRef} aria-hidden />
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
