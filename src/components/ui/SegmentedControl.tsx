import { motion } from 'motion/react';
import { ToggleGroup } from 'radix-ui';
import { useId, type ReactNode } from 'react';

import { cn } from './cn';
import { springs } from './motion';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** Esconde o texto (fica só o ícone, com o label como nome acessível). */
  iconOnly?: boolean;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** Nome acessível do grupo (ex.: "Tema"). */
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Escolha única entre poucas opções (ex.: Escuro/Claro/Sistema, 6/12/24 meses). Setas navegam. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  size = 'md',
  className,
}: SegmentedControlProps<T>) {
  const indicatorId = useId();
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        // Não deixa desmarcar: sempre há uma opção ativa
        const option = options.find((o) => o.value === next);
        if (option) onValueChange(option.value);
      }}
      aria-label={label}
      className={cn(
        'border-border bg-surface inline-flex items-center gap-0.5 rounded-input border p-0.5',
        size === 'sm' ? 'h-8' : 'h-10',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <ToggleGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled ?? false}
            aria-label={option.iconOnly ? option.label : undefined}
            title={option.iconOnly ? option.label : undefined}
            className={cn(
              'relative flex h-full items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap',
              'text-muted hover:text-primary transition-colors duration-150 data-[state=on]:text-primary',
              'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
              size === 'sm' ? 'px-2.5 text-xs' : 'px-3 text-sm',
              option.iconOnly && (size === 'sm' ? 'w-7 px-0' : 'w-9 px-0'),
            )}
          >
            {active ? (
              <motion.span
                aria-hidden
                layoutId={`${indicatorId}-segmento`}
                transition={springs.snappy}
                className="bg-elevated border-border shadow-card absolute inset-0 rounded-[9px] border"
              />
            ) : null}
            <span className="relative flex items-center gap-1.5">
              {option.icon}
              {option.iconOnly ? null : option.label}
            </span>
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup.Root>
  );
}
