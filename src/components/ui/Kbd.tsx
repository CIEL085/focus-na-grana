import type { ComponentProps } from 'react';

import { cn } from './cn';

/** Tecla de atalho (ex.: <Kbd>Ctrl</Kbd> <Kbd>K</Kbd>). */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'border-border bg-elevated text-muted inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] border px-1.5',
        'font-sans text-[11px] leading-none font-medium',
        className,
      )}
      {...props}
    />
  );
}
