import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from './cn';
import { usePressableClasses } from './use-motion-classes';

export interface ChipProps {
  children: ReactNode;
  /** Ícone antes do texto. */
  icon?: ReactNode;
  /** Cor de dado do usuário (ex.: cor da categoria) para o ponto. Não use para cores de interface. */
  dotColor?: string;
  /** Torna o chip selecionável (botão com aria-pressed). */
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  /** Torna o chip removível (botão "x" com nome acessível). */
  onRemove?: () => void;
  /** Texto do botão remover para leitores de tela. Padrão: "Remover <texto do chip>" quando for string. */
  removeLabel?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

/** Chip/tag (rounded-chip). Selecionável, removível, ou os dois. */
export function Chip({
  children,
  icon,
  dotColor,
  selected,
  onSelectedChange,
  onRemove,
  removeLabel,
  disabled = false,
  size = 'md',
  className,
}: ChipProps) {
  const pressable = usePressableClasses();
  const selectable = onSelectedChange !== undefined;
  const isSelected = selected === true;

  const content = (
    <>
      {dotColor ? (
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor }} />
      ) : null}
      {icon ? <span className="flex shrink-0 [&_svg]:size-3.5">{icon}</span> : null}
      <span className="truncate">{children}</span>
    </>
  );

  const label = removeLabel ?? (typeof children === 'string' ? `Remover ${children}` : 'Remover');

  return (
    <span
      data-selected={isSelected || undefined}
      data-disabled={disabled || undefined}
      className={cn(
        'rounded-chip inline-flex max-w-full items-center border text-sm font-medium',
        'transition-[scale,box-shadow,background-color,border-color,color] duration-150 ease-out',
        size === 'sm' ? 'h-7 text-xs' : 'h-8',
        isSelected
          ? 'border-brand-500 bg-brand-500/14 text-primary'
          : 'border-border bg-surface text-primary hover:border-brand-500/50',
        !disabled && 'hover:shadow-glow',
        !disabled && selectable && pressable,
        disabled && 'opacity-50',
        className,
      )}
    >
      {selectable ? (
        <button
          type="button"
          aria-pressed={isSelected}
          disabled={disabled}
          onClick={() => {
            onSelectedChange(!isSelected);
          }}
          className={cn(
            'rounded-chip flex h-full min-w-0 items-center gap-1.5 outline-offset-2',
            size === 'sm' ? 'px-2.5' : 'px-3',
            onRemove && 'pr-1',
          )}
        >
          {content}
        </button>
      ) : (
        <span
          className={cn('flex min-w-0 items-center gap-1.5', size === 'sm' ? 'px-2.5' : 'px-3', onRemove && 'pr-1')}
        >
          {content}
        </span>
      )}
      {onRemove ? (
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={onRemove}
          className="text-muted hover:bg-primary/10 hover:text-primary mr-1 flex size-5 shrink-0 items-center justify-center rounded-full transition-colors"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}
