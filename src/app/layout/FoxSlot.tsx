import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { FOX_POSE_ALT, FOX_POSES } from '@/components/mascot/fox-poses';
import { MascotDevPanel } from '@/components/mascot/DevPanel';
import { Mascot } from '@/components/mascot/Mascot';
import { MascotEngine } from '@/components/mascot/MascotEngine';
import { SpeechBubble } from '@/components/mascot/SpeechBubble';
import { bubbleDurationMs, tipIntervalMs } from '@/components/mascot/tips';
import { BottomSheet, BottomSheetContent, Button, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui';
import { useMascot, useMascotStore } from '@/stores/mascot';
import { useReducedMotionEffective, useUiPreferences } from '@/stores/ui-preferences';

import { OVERLAY_SELECTOR } from './shortcuts';
import { SIDEBAR_QUERY, useMediaQuery } from './use-media-query';

/**
 * Lugar fixo do Fox. Desktop/tablet: canto inferior direito, com balão de fala. Celular: avatar acima
 * da barra inferior; tocar abre a dica numa BottomSheet. Some quando o mascote está desligado.
 */
export function FoxSlot() {
  const { enabled } = useMascot();
  return enabled ? (
    <>
      <MascotEngine />
      <Fox />
    </>
  ) : null;
}

function Fox() {
  const { state } = useMascot();
  const reduced = useReducedMotionEffective();
  const frequency = useUiPreferences((s) => s.tipsFrequency);
  const hasSidebar = useMediaQuery(SIDEBAR_QUERY);
  const { pathname } = useLocation();

  const tip = useMascotStore((s) => s.tip);
  const bubbleOpen = useMascotStore((s) => s.bubbleOpen);
  const nextTip = useMascotStore((s) => s.nextTip);
  const dismissBubble = useMascotStore((s) => s.dismissBubble);
  const greetOnce = useMascotStore((s) => s.greetOnce);

  const [hop, setHop] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    greetOnce();
  }, [greetOnce]);

  // Nova dica ao trocar de tela (a primeira montagem não conta)
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    nextTip();
  }, [pathname, nextTip]);

  // Rotação a cada X minutos, conforme a preferência
  useEffect(() => {
    const timer = setInterval(() => {
      nextTip();
    }, tipIntervalMs(frequency));
    return () => {
      clearInterval(timer);
    };
  }, [frequency, nextTip]);

  // O balão some sozinho
  useEffect(() => {
    if (!bubbleOpen) return;
    const timer = setTimeout(dismissBubble, bubbleDurationMs(tip.text));
    return () => {
      clearTimeout(timer);
    };
  }, [bubbleOpen, tip.id, tip.text, dismissBubble]);

  // Esc fecha o balão, a menos que uma sobreposição (diálogo, menu) tenha o teclado
  useEffect(() => {
    if (!bubbleOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && document.querySelector(OVERLAY_SELECTOR) === null) {
        dismissBubble();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bubbleOpen, dismissBubble]);

  function onFoxClick() {
    setHop((h) => h + 1);
    nextTip({ force: true });
    if (!hasSidebar) setSheetOpen(true);
  }

  const label = `${FOX_POSE_ALT[state]}. Toque para ver uma dica`;

  if (hasSidebar) {
    return (
      <div className="fixed right-4 bottom-4 z-20 size-28 lg:right-6 lg:bottom-6">
        <SpeechBubble text={tip.text} tipId={tip.id} open={bubbleOpen} reduced={reduced} />
        <button type="button" aria-label={label} onClick={onFoxClick} className="size-full cursor-pointer rounded-full">
          <Mascot state={state} reduced={reduced} hopSignal={hop} />
        </button>
        {import.meta.env.DEV ? <MascotDevPanel className="absolute right-full bottom-0 mr-2" /> : null}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={onFoxClick}
        className="border-border bg-surface shadow-card fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] left-4 z-30 size-12 overflow-hidden rounded-full border"
      >
        <Mascot state={state} reduced={reduced} variant="avatar" hopSignal={hop} />
      </button>
      {import.meta.env.DEV ? (
        <MascotDevPanel className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+4.25rem)] left-4 z-30" />
      ) : null}
      <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <BottomSheetContent aria-describedby="fox-tip">
          <DialogHeader>
            <DialogTitle>Dica do Fox</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-4">
            <img src={FOX_POSES[state]} alt="" width={96} height={96} className="size-24 shrink-0 object-contain" />
            <DialogDescription id="fox-tip" aria-live="polite" className="text-primary text-base">
              {tip.text}
            </DialogDescription>
          </div>
          <Button
            variant="secondary"
            className="mt-5 self-start"
            onClick={() => {
              nextTip({ force: true });
            }}
          >
            Outra dica
          </Button>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
