import { X } from 'lucide-react';
import { AnimatePresence, motion, useDragControls, type TargetAndTransition } from 'motion/react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';

import { cn } from './cn';
import { DialogStateContext, useDialogState } from './dialog-context';
import { springs } from './motion';
import { useControllableState } from './use-controllable-state';

/* -------------------------------------------------------------------------------------------------
 * Raiz (Dialog, Drawer e BottomSheet compartilham a mesma: muda só o conteúdo)
 * -----------------------------------------------------------------------------------------------*/

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

export function Dialog({ open, defaultOpen = false, onOpenChange, children }: DialogProps) {
  const [isOpen, setOpen] = useControllableState({ value: open, defaultValue: defaultOpen, onChange: onOpenChange });
  const state = useMemo(() => ({ open: isOpen, setOpen }), [isOpen, setOpen]);
  return (
    <DialogStateContext value={state}>
      <DialogPrimitive.Root open={isOpen} onOpenChange={setOpen}>
        {children}
      </DialogPrimitive.Root>
    </DialogStateContext>
  );
}

/** Mesmo componente com nomes alternativos para deixar o uso legível. */
export function Modal(props: DialogProps) {
  return <Dialog {...props} />;
}
export function Drawer(props: DialogProps) {
  return <Dialog {...props} />;
}
export function BottomSheet(props: DialogProps) {
  return <Dialog {...props} />;
}

export function DialogTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger {...props} />;
}
export function DialogClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close {...props} />;
}

/* -------------------------------------------------------------------------------------------------
 * Superfície animada
 * -----------------------------------------------------------------------------------------------*/

type Placement = 'center' | 'right' | 'left' | 'bottom';

const placementClasses: Record<Placement, string> = {
  center: cn(
    'fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2',
    'max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-card p-6',
  ),
  right: cn(
    'fixed inset-y-0 right-0 z-50 flex h-dvh w-full max-w-md flex-col overflow-y-auto border-l p-6',
    'pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]',
  ),
  left: cn(
    'fixed inset-y-0 left-0 z-50 flex h-dvh w-full max-w-md flex-col overflow-y-auto border-r p-6',
    'pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]',
  ),
  bottom: cn(
    'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-[24px] border-t px-5 pt-2',
    'pb-[max(1.25rem,env(safe-area-inset-bottom))]',
  ),
};

const placementMotion: Record<
  Placement,
  { initial: TargetAndTransition; animate: TargetAndTransition; exit: TargetAndTransition }
> = {
  center: {
    initial: { opacity: 0, y: 24, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 12, scale: 0.98 },
  },
  right: { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } },
  left: { initial: { x: '-100%' }, animate: { x: 0 }, exit: { x: '-100%' } },
  bottom: { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } },
};

const centerSizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const;

interface SurfaceProps extends Omit<ComponentProps<typeof DialogPrimitive.Content>, 'asChild' | 'forceMount'> {
  /** Esconde o botão "x" de fechar. */
  hideClose?: boolean;
}

function ModalSurface({
  placement,
  className,
  children,
  hideClose = false,
  onCloseAutoFocus,
  ...props
}: SurfaceProps & { placement: Placement }) {
  const { open, setOpen } = useDialogState();
  const dragControls = useDragControls();

  /*
   * Elemento focado quando o diálogo abriu (botão, atalho de teclado...). O Radix só devolve o foco a um
   * <DialogTrigger>; quem abre por estado controlado ficaria sem foco ao fechar. Capturado no render em
   * que `open` vira true, antes de o conteúdo montar e roubar o foco.
   */
  const [wasOpen, setWasOpen] = useState(open);
  const [returnFocusTo, setReturnFocusTo] = useState<Element | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setReturnFocusTo(document.activeElement);
  }
  const anim = placementMotion[placement];
  const isSheet = placement === 'bottom';

  return (
    <AnimatePresence>
      {open ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay asChild forceMount>
            <motion.div
              className="bg-scrim fixed inset-0 z-50 backdrop-blur-[6px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
          </DialogPrimitive.Overlay>
          <DialogPrimitive.Content
            asChild
            forceMount
            {...props}
            onCloseAutoFocus={(event) => {
              onCloseAutoFocus?.(event);
              if (event.defaultPrevented) return;
              // Sem elemento válido, deixa o Radix seguir (ele foca o <DialogTrigger>, se houver)
              if (
                returnFocusTo instanceof HTMLElement &&
                returnFocusTo !== document.body &&
                returnFocusTo.isConnected
              ) {
                event.preventDefault();
                returnFocusTo.focus({ preventScroll: true });
              }
            }}
          >
            <motion.div
              className={cn(
                'border-border bg-elevated text-primary shadow-elevated outline-none',
                placement === 'center' && 'border',
                placementClasses[placement],
                className,
              )}
              initial={anim.initial}
              animate={anim.animate}
              exit={anim.exit}
              transition={springs.sheet}
              drag={isSheet ? 'y' : false}
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.7 }}
              onDragEnd={(_event, info) => {
                if (isSheet && (info.offset.y > 120 || info.velocity.y > 600)) setOpen(false);
              }}
            >
              {isSheet ? (
                <div
                  className="flex shrink-0 cursor-grab touch-none justify-center pt-1 pb-3 active:cursor-grabbing"
                  onPointerDown={(event) => {
                    dragControls.start(event);
                  }}
                >
                  <span aria-hidden className="bg-primary/20 h-1.5 w-10 rounded-full" />
                </div>
              ) : null}
              {children}
              {hideClose ? null : (
                <DialogPrimitive.Close
                  aria-label="Fechar"
                  className={cn(
                    'text-muted hover:bg-primary/8 hover:text-primary absolute flex size-9 items-center justify-center rounded-full transition-colors',
                    isSheet ? 'top-3 right-3' : 'top-4 right-4',
                    placement !== 'center' && !isSheet && 'top-[max(1rem,env(safe-area-inset-top))]',
                  )}
                >
                  <X aria-hidden className="size-4.5" />
                </DialogPrimitive.Close>
              )}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </AnimatePresence>
  );
}

/** Modal central: spring vindo de baixo com backdrop blur. */
export function DialogContent({
  size = 'md',
  className,
  ...props
}: SurfaceProps & { size?: keyof typeof centerSizes }) {
  return <ModalSurface placement="center" className={cn(centerSizes[size], className)} {...props} />;
}

/** Painel lateral (direita por padrão). */
export function DrawerContent({ side = 'right', ...props }: SurfaceProps & { side?: 'right' | 'left' }) {
  return <ModalSurface placement={side} {...props} />;
}

/** Folha que sobe de baixo (celular). Arraste a alça para baixo para fechar. */
export function BottomSheetContent(props: SurfaceProps) {
  return <ModalSurface placement="bottom" {...props} />;
}

/* -------------------------------------------------------------------------------------------------
 * Partes
 * -----------------------------------------------------------------------------------------------*/

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mb-5 flex flex-col gap-1.5 pr-10', className)} {...props} />;
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('font-display text-lg leading-tight font-semibold text-balance', className)}
      {...props}
    />
  );
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-muted text-sm leading-relaxed', className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end', className)}
      {...props}
    />
  );
}
