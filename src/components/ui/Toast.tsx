import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Toast as ToastPrimitive } from 'radix-ui';

import { cn } from './cn';
import { springs } from './motion';
import { useToast, type ToastTone } from './use-toast';

const toneIcon: Record<ToastTone, typeof Info | null> = {
  default: null,
  success: CircleCheck,
  danger: CircleExclamationPoint,
  warning: TriangleExclamationPoint,
  info: Info,
};

const toneIconClass: Record<ToastTone, string> = {
  default: '',
  success: 'text-success-text',
  danger: 'text-danger-text',
  warning: 'text-warning-text',
  info: 'text-info-text',
};

/**
 * Renderiza os toasts disparados por `toast()` / `useToast()`. Fica uma vez só, no providers do app.
 * No celular aparecem no topo (a barra inferior ocupa a base); no desktop, no canto inferior direito.
 */
export function Toaster() {
  const { toasts, dismiss } = useToast();

  return (
    <ToastPrimitive.Provider swipeDirection="right" label="Notificação">
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const Icon = toneIcon[item.tone];
          return (
            <ToastPrimitive.Root
              key={item.id}
              asChild
              forceMount
              duration={item.duration ?? 5000}
              type={item.tone === 'danger' ? 'foreground' : 'background'}
              onOpenChange={(open) => {
                if (!open) dismiss(item.id);
              }}
            >
              <motion.li
                layout
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
                transition={springs.sheet}
                className={cn(
                  'border-border bg-elevated text-primary shadow-elevated pointer-events-auto relative flex w-full items-start gap-3 rounded-card border p-4 pr-11',
                )}
              >
                {Icon ? <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', toneIconClass[item.tone])} /> : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <ToastPrimitive.Title className="text-sm leading-snug font-semibold">
                    {item.title}
                  </ToastPrimitive.Title>
                  {item.description ? (
                    <ToastPrimitive.Description className="text-muted text-sm leading-relaxed">
                      {item.description}
                    </ToastPrimitive.Description>
                  ) : null}
                  {item.action ? (
                    <ToastPrimitive.Action
                      altText={item.action.altText}
                      onClick={item.action.onClick}
                      className="text-brand-text mt-1 self-start text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {item.action.label}
                    </ToastPrimitive.Action>
                  ) : null}
                </div>
                <ToastPrimitive.Close
                  aria-label="Fechar notificação"
                  className="text-muted hover:bg-primary/8 hover:text-primary absolute top-3 right-3 flex size-7 items-center justify-center rounded-full transition-colors"
                >
                  <X aria-hidden className="size-4" />
                </ToastPrimitive.Close>
              </motion.li>
            </ToastPrimitive.Root>
          );
        })}
      </AnimatePresence>
      <ToastPrimitive.Viewport
        className={cn(
          'fixed inset-x-0 top-0 z-100 mx-auto flex max-h-dvh w-full max-w-sm flex-col gap-2 p-4 outline-none',
          'pt-[max(1rem,env(safe-area-inset-top))]',
          'sm:top-auto sm:right-0 sm:bottom-0 sm:left-auto sm:mx-0 sm:max-w-sm sm:pb-6',
        )}
      />
    </ToastPrimitive.Provider>
  );
}
