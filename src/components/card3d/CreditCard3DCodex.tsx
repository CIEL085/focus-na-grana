import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react';
import { useId, useRef, type ComponentProps, type PointerEvent } from 'react';

import { cn, useControllableState } from '@/components/ui';
import { formatBRL } from '@/lib/money';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import type { CreditCard3D } from './CreditCard3D';
import { CARD_BRANDS, CARD_CHIP_STYLE, CARD_INK, CARD_TEXTURES, CARD_THEMES } from './card-textures';

type Props = ComponentProps<typeof CreditCard3D>;

// Arte impressa: os sulcos usam a tinta da textura e o reflexo simula luz branca sobre o verniz.
const grooves =
  'repeating-radial-gradient(ellipse closest-side, transparent 0 5%, currentColor 5.2% 5.7%, transparent 6%)';
const suspension = { stiffness: 200, damping: 23, mass: 0.85 };
const dayText = (day: number) => (day > 0 ? String(day) : '—');

export function CreditCard3DCodex({ card, interactive = true, flipped: value, onFlippedChange, className }: Props) {
  const reduced = useReducedMotionEffective();
  const [flipped, setFlipped] = useControllableState({ value, defaultValue: false, onChange: onFlippedChange });
  const description = useId();
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const rotateX = useSpring(0, suspension);
  const rotateY = useSpring(0, suspension);
  const lightX = useMotionValue(50);
  const lightY = useMotionValue(50);
  const shine = useSpring(0, suspension);
  const reflection = useMotionTemplate`radial-gradient(ellipse 48% 68% at ${lightX}% ${lightY}%, rgb(255 255 255 / 0.34), transparent 95%)`;
  const canTilt = interactive && !reduced;

  function track(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary) return;
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) dragged.current = true;
    if (!canTilt || (event.pointerType !== 'mouse' && !start)) return;

    // A caixa de interação fica imóvel. A superfície inclina como um disco, com curso limitado nos cantos.
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = Math.max(-1, Math.min(1, (2 * (event.clientX - box.left)) / box.width - 1));
    const y = Math.max(-1, Math.min(1, (2 * (event.clientY - box.top)) / box.height - 1));
    const lever = 1 / Math.sqrt(1 + x * x + y * y);
    rotateX.set(-12 * y * lever);
    rotateY.set(17 * x * lever);
    lightX.set(50 + x * 50);
    lightY.set(50 + y * 50);
    shine.set(1);
  }

  function rest() {
    press.current = null;
    rotateX.set(0);
    rotateY.set(0);
    shine.set(0);
  }

  const art = CARD_TEXTURES[card.texture];
  const ink = CARD_INK[art.ink];
  const last4 = card.last4.slice(-4);
  const limit = formatBRL(card.limit);
  const details = `Limite de ${limit}, fechamento dia ${dayText(card.closingDay)} e vencimento dia ${dayText(card.dueDay)}.`;
  const Surface = interactive ? 'button' : 'div';
  const backdrop = (
    <>
      {art.image && (
        <img src={art.image} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
      )}
      <span
        aria-hidden
        className="absolute -top-[20%] -right-[17%] h-[134%] w-[60%] -rotate-35 rounded-full opacity-35"
        style={{ backgroundImage: grooves }}
      />
      {canTilt && (
        <motion.span
          aria-hidden
          className="absolute inset-0 mix-blend-soft-light"
          style={{ background: reflection, opacity: shine }}
        />
      )}
    </>
  );
  const face = 'absolute inset-0 overflow-hidden rounded-[4.4cqw] [backface-visibility:hidden]';
  const faceStyle = { background: art.background, color: ink.color };

  return (
    <div className={cn('@container relative w-full', className)}>
      <Surface
        type={interactive ? 'button' : undefined}
        role={interactive ? 'button' : undefined}
        aria-pressed={interactive ? flipped : undefined}
        aria-hidden={!interactive || undefined}
        aria-label={interactive ? `Cartão ${card.nickname}, final ${last4}` : undefined}
        aria-describedby={interactive ? description : undefined}
        className={cn(
          'relative block aspect-[1.586] w-full touch-pan-y rounded-[4.4cqw] text-left select-none [perspective:850px]',
          interactive &&
            'focus-visible:outline-brand-500 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-4',
        )}
        onPointerDown={
          interactive
            ? (event) => {
                if (!event.isPrimary) return;
                press.current = { x: event.clientX, y: event.clientY };
                dragged.current = false;
                track(event);
              }
            : undefined
        }
        onPointerMove={interactive ? track : undefined}
        onPointerUp={
          interactive
            ? (event) => {
                if (!event.isPrimary) return;
                track(event);
                press.current = null;
                if (event.pointerType !== 'mouse') rest();
              }
            : undefined
        }
        onPointerLeave={
          interactive
            ? () => {
                if (press.current) dragged.current = true;
                rest();
              }
            : undefined
        }
        onPointerCancel={interactive ? rest : undefined}
        onClick={
          interactive
            ? (event) => {
                // O botão nativo também emite click para Enter, Espaço e tecnologia assistiva.
                if (event.detail === 0 || !dragged.current) setFlipped(!flipped);
              }
            : undefined
        }
      >
        <motion.span
          className="absolute inset-0 [transform-style:preserve-3d]"
          style={{ rotateX: canTilt ? rotateX : 0, rotateY: canTilt ? rotateY : 0 }}
        >
          <span
            className={cn(
              'shadow-elevated absolute inset-0 rounded-[4.4cqw] [transform-style:preserve-3d]',
              !reduced && 'transition-transform duration-300 ease-out',
            )}
            style={{ transform: flipped && !reduced ? 'rotateX(180deg)' : 'none' }}
          >
            {(!reduced || !flipped) && (
              <span className={face} style={faceStyle} aria-hidden={flipped}>
                {backdrop}
                <span className="relative flex h-full flex-col items-start justify-between p-[6cqw]">
                  <span className="flex w-full items-center justify-between gap-[4cqw]">
                    <span className="truncate text-[3.8cqw] font-semibold tracking-wide">{card.bank}</span>
                    <span
                      aria-hidden
                      className="h-[8.2cqw] w-[11cqw] shrink-0 rounded-[1.7cqw]"
                      style={CARD_CHIP_STYLE}
                    />
                  </span>
                  <span className="font-display max-w-full truncate text-[8cqw] leading-none font-medium">
                    {card.nickname}
                  </span>
                  <span className="flex w-full items-end justify-between gap-[2cqw] border-t border-current pt-[2.4cqw]">
                    <span
                      className="font-mono text-[5.4cqw] leading-none tracking-[0.1em]"
                      style={{ textShadow: ink.emboss }}
                    >
                      •••• {last4}
                    </span>
                    <span className="text-[3.2cqw] font-semibold tracking-wide uppercase">
                      {CARD_BRANDS[card.brand]}
                    </span>
                  </span>
                </span>
              </span>
            )}
            {(!reduced || flipped) && (
              <span
                className={face}
                style={{ ...faceStyle, transform: reduced ? undefined : 'rotateX(180deg)' }}
                aria-hidden={!flipped}
              >
                {backdrop}
                <span className="relative flex h-full flex-col justify-between p-[6cqw]">
                  <span className="flex items-center gap-[2cqw] text-[3.6cqw] font-semibold">
                    <span
                      aria-hidden
                      className="h-[1cqw] w-[6cqw] rounded-full"
                      style={{ background: CARD_THEMES[card.theme].color }}
                    />
                    Limite
                  </span>
                  <span className="font-display tabular truncate text-[8cqw] leading-none font-medium">{limit}</span>
                  <span className="grid grid-cols-2 gap-[3cqw] border-t border-current pt-[2.4cqw] text-[3.6cqw]">
                    <span>
                      Fechamento <strong className="block">Dia {dayText(card.closingDay)}</strong>
                    </span>
                    <span>
                      Vencimento <strong className="block">Dia {dayText(card.dueDay)}</strong>
                    </span>
                  </span>
                </span>
              </span>
            )}
          </span>
        </motion.span>
      </Surface>
      {interactive && (
        <span id={description} className="sr-only">
          {flipped ? details : `${card.bank}, ${CARD_BRANDS[card.brand]}. Ative para ver o limite e os dias da fatura.`}
        </span>
      )}
    </div>
  );
}
