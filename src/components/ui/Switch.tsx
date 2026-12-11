import { Switch as SwitchPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { cn } from './cn';
import { useFormFieldControl } from './form-field-context';

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  const field = useFormFieldControl();
  const reduced = useReducedMotionEffective();
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer border-border-control bg-elevated inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-chip border p-0.5',
        'transition-[background-color,border-color] duration-200',
        'data-[state=checked]:border-brand-500 data-[state=checked]:bg-brand-500',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...field}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'bg-muted pointer-events-none block size-4.5 rounded-full shadow-sm',
          'data-[state=checked]:bg-on-brand data-[state=checked]:translate-x-5',
          !reduced && 'transition-[translate,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
      />
    </SwitchPrimitive.Root>
  );
}
