import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from './cn';
import { usePopoverEnterClasses } from './use-motion-classes';

/** Fica no providers do app; controla o atraso de todos os tooltips. */
export function TooltipProvider({
  delayDuration = 300,
  skipDelayDuration = 200,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} skipDelayDuration={skipDelayDuration} {...props} />;
}

interface TooltipProps {
  /** Texto do tooltip. Não coloque informação essencial só aqui (no toque ele não aparece). */
  content: ReactNode;
  /** Elemento focável que dispara o tooltip. */
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  /** Desliga o tooltip sem mudar a árvore (ex.: sidebar expandida já mostra o texto). */
  disabled?: boolean;
  className?: string;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  align = 'center',
  disabled = false,
  className,
}: TooltipProps) {
  const enter = usePopoverEnterClasses();
  return (
    <TooltipPrimitive.Root {...(disabled ? { open: false } : {})}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={8}
          className={cn(
            'border-border bg-elevated text-primary shadow-elevated z-50 max-w-64 rounded-[10px] border px-2.5 py-1.5 text-xs font-medium',
            'origin-(--radix-tooltip-content-transform-origin)',
            enter,
            className,
          )}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
