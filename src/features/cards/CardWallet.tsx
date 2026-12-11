import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

import { CreditCard3D } from '@/components/card3d';
import { IconButton, springs } from '@/components/ui';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Card } from '@/types/entities';

import { STACK_BEHIND, stackDepth, wrapIndex } from './card-view';

interface CardWalletProps {
  cards: Card[];
  active: number;
  onActiveChange: (index: number) => void;
}

/** Arraste horizontal maior que isso troca de cartão. */
const SWIPE_PX = 70;
/** Quanto cada cartão de trás aparece acima do da frente. */
const STACK_STEP_PX = 16;

/**
 * Wallet empilhada (§4.2): o cartão ativo na frente (inclina e vira), os próximos aparecem atrás.
 * Troca com setas do teclado, botões, arraste lateral ou clicando no cartão de trás.
 */
export function CardWallet({ cards, active, onActiveChange }: CardWalletProps) {
  const reduced = useReducedMotionEffective();
  const count = cards.length;
  const swipeStart = useRef<number | null>(null);
  const go = (delta: number) => {
    onActiveChange(wrapIndex(active + delta, count));
  };
  const current = cards[active];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (count < 2) return;
    if (event.key === 'ArrowRight') go(1);
    else if (event.key === 'ArrowLeft') go(-1);
    else return;
    event.preventDefault();
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (start === null || count < 2) return;
    const dx = event.clientX - start;
    if (Math.abs(dx) >= SWIPE_PX) go(dx < 0 ? 1 : -1);
  }

  return (
    <div
      role="region"
      aria-roledescription="carrossel"
      aria-label="Seus cartões"
      onKeyDown={onKeyDown}
      className="mx-auto flex w-full max-w-sm flex-col items-center gap-4"
    >
      <div
        className="relative w-full"
        style={{ paddingTop: `${STACK_BEHIND * STACK_STEP_PX}px` }}
        onPointerDown={(event) => {
          swipeStart.current = event.clientX;
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
      >
        <div className="relative aspect-[1.586] w-full">
          {cards.map((card, index) => {
            const { depth, visible } = stackDepth(index, active, count);
            const front = depth === 0;
            return (
              <motion.div
                key={card.id}
                className="absolute inset-0"
                style={{ originY: 0, zIndex: count - depth, pointerEvents: visible ? 'auto' : 'none' }}
                initial={false}
                animate={{
                  y: -depth * STACK_STEP_PX,
                  scale: 1 - depth * 0.06,
                  // Opacos: um cartão translúcido deixaria ver o texto do de trás
                  opacity: visible ? 1 : 0,
                }}
                transition={springs.soft}
                inert={!front}
                onClick={
                  front
                    ? undefined
                    : () => {
                        onActiveChange(index);
                      }
                }
              >
                <CreditCard3D card={card} interactive={front} className={front ? '' : 'cursor-pointer'} />
              </motion.div>
            );
          })}
        </div>
      </div>

      {count > 1 ? (
        <div className="flex items-center gap-3">
          <IconButton
            label="Cartão anterior"
            variant="secondary"
            size="sm"
            onClick={() => {
              go(-1);
            }}
          >
            <ChevronLeft />
          </IconButton>
          <span className="text-muted tabular min-w-14 text-center text-sm">
            {active + 1} de {count}
          </span>
          <IconButton
            label="Próximo cartão"
            variant="secondary"
            size="sm"
            onClick={() => {
              go(1);
            }}
          >
            <ChevronRight />
          </IconButton>
        </div>
      ) : null}
      <p className="text-muted text-center text-xs">
        {reduced
          ? 'Toque no cartão para ver o verso'
          : 'Arraste ou passe o mouse para inclinar · toque para ver o verso'}
        {count > 1 ? <span className="hidden sm:inline"> · setas do teclado trocam de cartão</span> : null}
      </p>
      <p aria-live="polite" className="sr-only">
        {current ? `${current.nickname}, final ${current.last4}. Cartão ${active + 1} de ${count}.` : ''}
      </p>
    </div>
  );
}
