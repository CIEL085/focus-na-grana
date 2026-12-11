import type { ComponentProps, ReactNode } from 'react';

import { cn } from './cn';
import { fieldBaseClasses } from './field-classes';
import { useFormFieldControl } from './form-field-context';

export interface InputProps extends ComponentProps<'input'> {
  /** Ícone ou texto fixo à esquerda (ex.: lupa, "R$"). */
  leading?: ReactNode;
  /** Ícone ou texto fixo à direita. */
  trailing?: ReactNode;
}

export function Input({ className, leading, trailing, type = 'text', ...props }: InputProps) {
  const field = useFormFieldControl();
  const input = (
    <input
      type={type}
      className={cn(fieldBaseClasses, 'h-10 px-3', leading ? 'pl-10' : '', trailing ? 'pr-10' : '', className)}
      {...field}
      {...props}
    />
  );

  if (!leading && !trailing) return input;

  return (
    <div className="relative">
      {leading ? (
        <span className="text-muted pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm [&_svg]:size-4">
          {leading}
        </span>
      ) : null}
      {input}
      {trailing ? (
        <span className="text-muted absolute inset-y-0 right-3 flex items-center text-sm [&_svg]:size-4">
          {trailing}
        </span>
      ) : null}
    </div>
  );
}

export function Textarea({ className, rows = 3, ...props }: ComponentProps<'textarea'>) {
  const field = useFormFieldControl();
  return (
    <textarea
      rows={rows}
      className={cn(fieldBaseClasses, 'min-h-20 resize-y px-3 py-2.5 leading-relaxed', className)}
      {...field}
      {...props}
    />
  );
}
