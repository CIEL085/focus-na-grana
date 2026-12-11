import { Nfc } from 'lucide-react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

import { cn, springs, useControllableState } from '@/components/ui';
import { formatBRL } from '@/lib/money';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Card } from '@/types/entities';

import {
  CARD_BRANDS,
  CARD_CHIP_STYLE,
  CARD_INK,
  CARD_STRIPE_BACKGROUND,
  CARD_TEXTURES,
  cardGlare,
  cardThemeGlow,
} from './card-textures';
import { RESTING_TILT, tiltFromPointer } from './card-tilt';

export type CreditCard3DData = Pick<
  Card,
  'nickname' | 'bank' | 'brand' | 'last4' | 'limit' | 'closingDay' | 'dueDay' | 'theme' | 'texture'
>;

interface CreditCard3DProps {
  card: CreditCard3DData;
  /** Inclina com mouse/dedo e vira ao clicar ou com Enter/Espaço. `false` = imagem estática (aria-hidden). */
  interactive?: boolean;
  flipped?: boolean;
  onFlippedChange?: (flipped: boolean) => void;
  className?: string;
}

/** Arrastou mais que isso entre apertar e soltar: foi gesto (tilt/swipe), não clique. */
const CLICK_SLOP_PX = 8;
/** Dia 0 = ainda não informado (cartão montado ao vivo no formulário). */
const dayText = (day: number) => (day > 0 ? String(day) : '—');
const tiltSpring = { stiffness: 260, damping: 24, mass: 0.6 };

/**
 * Cartão de crédito 3D (§4.2): perspectiva, inclinação seguindo o ponteiro, reflexo de luz, chip, números em
 * relevo (só os 4 últimos dígitos) e verso com limite, fechamento e vencimento. Com animação reduzida não
 * inclina e o flip vira troca direta de face.
 */
export function CreditCard3D({
  card,
  interactive = true,
  flipped: flippedProp,
  onFlippedChange,
  className,
}: CreditCard3DProps) {
  const reduced = useReducedMotionEffective();
  const [flipped, setFlipped] = useControllableState({
    value: flippedProp,
    defaultValue: false,
    onChange: onFlippedChange,
  });
  const descriptionId = useId();
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const glareX = useMotionValue(RESTING_TILT.glareX);
  const glareY = useMotionValue(RESTING_TILT.glareY);
  const glareOpacity = useMotionValue(0);
  const springX = useSpring(rotateX, tiltSpring);
  const springY = useSpring(rotateY, tiltSpring);
  const glare = useTransform(() => cardGlare(glareX.get(), glareY.get()));

  const canTilt = interactive && !reduced;

  function tiltTo(event: PointerEvent<HTMLDivElement>) {
    const t = tiltFromPointer(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    rotateX.set(t.rotateX);
    rotateY.set(t.rotateY);
    glareX.set(t.glareX);
    glareY.set(t.glareY);
    glareOpacity.set(1);
  }

  function rest() {
    rotateX.set(0);
    rotateY.set(0);
    glareOpacity.set(0);
  }

  const handlers = interactive
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-label': `Cartão ${card.nickname}, final ${card.last4}`,
        'aria-describedby': descriptionId,
        'aria-pressed': flipped,
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
          pressStart.current = { x: event.clientX, y: event.clientY };
          moved.current = false;
          if (canTilt && event.pointerType !== 'mouse') tiltTo(event);
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
          const start = pressStart.current;
          if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) {
            moved.current = true;
          }
          // Mouse inclina só de passar; dedo/caneta inclinam enquanto arrastam
          if (canTilt && (event.pointerType === 'mouse' || start)) tiltTo(event);
        },
        onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
          pressStart.current = null;
          if (event.pointerType !== 'mouse') rest();
        },
        onPointerCancel: () => {
          pressStart.current = null;
          rest();
        },
        onPointerLeave: () => {
          pressStart.current = null;
          rest();
        },
        onClick: () => {
          if (!moved.current) setFlipped(!flipped);
          moved.current = false;
        },
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          setFlipped(!flipped);
        },
      }
    : { 'aria-hidden': true };

  const art = CARD_TEXTURES[card.texture];
  const ink = CARD_INK[art.ink];
  const faceStyle: CSSProperties = {
    color: ink.color,
    background: art.background,
    // Contorno de sombra pelo token do tema do app + brilho na cor do tema do cartão
    boxShadow: `var(--shadow-elevated), ${cardThemeGlow(card.theme)}`,
  };
  const faceClass = 'absolute inset-0 overflow-hidden rounded-[4.6cqw] [backface-visibility:hidden]';
  const glareLayer = canTilt ? (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute inset-0 mix-blend-soft-light"
      style={{ background: glare, opacity: glareOpacity }}
    />
  ) : null;
  const textureImage = art.image ? (
    <img src={art.image} alt="" aria-hidden draggable={false} className="absolute inset-0 size-full object-cover" />
  ) : null;

  const front = (
    <div className={faceClass} style={faceStyle}>
      {textureImage}
      <div className="relative flex h-full flex-col justify-between p-[6.5cqw]">
        <div className="flex items-start justify-between gap-[3cqw]">
          <span className="truncate text-[4.4cqw] font-semibold tracking-[0.02em]">{card.bank}</span>
          <Nfc aria-hidden className="size-[6.5cqw] shrink-0" style={{ color: ink.muted }} />
        </div>
        <div>
          <div className="h-[10.5cqw] w-[14.5cqw] rounded-[2cqw]" style={CARD_CHIP_STYLE} />
          <p
            className="font-display tabular mt-[4cqw] text-[7.6cqw] leading-none font-medium tracking-[0.14em]"
            style={{ textShadow: ink.emboss }}
          >
            •••• {card.last4}
          </p>
        </div>
        <div className="flex items-end justify-between gap-[3cqw]">
          <span className="truncate text-[4cqw] font-medium tracking-[0.08em] uppercase">{card.nickname}</span>
          <span className="font-display shrink-0 text-[5.2cqw] font-bold tracking-[0.02em] italic">
            {CARD_BRANDS[card.brand]}
          </span>
        </div>
      </div>
      {glareLayer}
    </div>
  );

  const back = (
    <div className={faceClass} style={{ ...faceStyle, transform: reduced ? undefined : 'rotateY(180deg)' }}>
      {textureImage}
      <div className="relative flex h-full flex-col">
        <div className="mt-[7cqw] h-[13cqw] w-full" style={{ background: CARD_STRIPE_BACKGROUND }} />
        <dl className="grid flex-1 grid-cols-3 content-center gap-[3cqw] px-[6.5cqw]">
          <BackItem label="Limite" value={formatBRL(card.limit)} />
          <BackItem label="Fecha dia" value={dayText(card.closingDay)} />
          <BackItem label="Vence dia" value={dayText(card.dueDay)} />
        </dl>
        <p className="px-[6.5cqw] pb-[5cqw] text-[3.4cqw] font-medium">
          {card.nickname} · final {card.last4}
        </p>
      </div>
      {glareLayer}
    </div>
  );

  return (
    <div className={cn('@container relative w-full [perspective:1100px]', className)}>
      <motion.div
        {...handlers}
        className={cn(
          'relative aspect-[1.586] w-full touch-pan-y rounded-[4.6cqw] outline-none select-none [transform-style:preserve-3d]',
          interactive && 'cursor-pointer',
          'focus-visible:ring-brand-500 focus-visible:ring-offset-base focus-visible:ring-3 focus-visible:ring-offset-2',
        )}
        style={{ rotateX: canTilt ? springX : 0, rotateY: canTilt ? springY : 0 }}
      >
        {reduced ? (
          // Animação reduzida: sem giro, troca direta da face
          flipped ? (
            back
          ) : (
            front
          )
        ) : (
          <motion.div
            className="absolute inset-0 [transform-style:preserve-3d]"
            initial={false}
            animate={{ rotateY: flipped ? 180 : 0 }}
            transition={springs.soft}
          >
            {front}
            {back}
          </motion.div>
        )}
      </motion.div>
      {interactive ? (
        <p id={descriptionId} className="sr-only">
          Limite de {formatBRL(card.limit)}, fecha dia {card.closingDay} e vence dia {card.dueDay}. Enter ou Espaço vira
          o cartão.
        </p>
      ) : null}
    </div>
  );
}

function BackItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[3.2cqw] font-medium tracking-[0.06em] uppercase">{label}</dt>
      <dd className="font-display tabular mt-[1cqw] truncate text-[4.6cqw] font-semibold">{value}</dd>
    </div>
  );
}
