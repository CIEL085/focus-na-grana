import { Slider } from 'radix-ui';
import { useId, type ReactNode } from 'react';

import { cn } from '@/components/ui';

interface ScenarioSliderProps {
  label: string;
  /** Valor exibido ao lado do rótulo (ex.: "20%", "R$ 500,00"). */
  valueText: string;
  value: number;
  min?: number;
  max: number;
  step: number;
  disabled?: boolean;
  description?: ReactNode;
  /** Enquanto arrasta (só o número muda). */
  onChange: (value: number) => void;
  /** Ao soltar ou a cada passo do teclado: aí o gráfico recalcula. */
  onCommit: (value: number) => void;
}

/** Slider do simulador (Radix): rótulo, valor ao lado e trilha com as cores da marca. */
export function ScenarioSlider({
  label,
  valueText,
  value,
  min = 0,
  max,
  step,
  disabled = false,
  description,
  onChange,
  onCommit,
}: ScenarioSliderProps) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className="flex flex-col gap-2">
      {/* Só o controle fica apagado: a descrição explica como liberar e precisa de contraste AA */}
      <div className={cn('flex flex-col gap-2', disabled && 'opacity-60')}>
        <div className="flex items-baseline justify-between gap-3">
          <span id={id} className="text-sm font-medium">
            {label}
          </span>
          <span className="tabular text-brand-text text-sm font-semibold">{valueText}</span>
        </div>
        <Slider.Root
          value={[value]}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onValueChange={([v]) => {
            if (v !== undefined) onChange(v);
          }}
          onValueCommit={([v]) => {
            if (v !== undefined) onCommit(v);
          }}
          className="relative flex h-6 touch-none items-center select-none"
        >
          <Slider.Track className="bg-primary/10 relative h-2 grow overflow-hidden rounded-full">
            <Slider.Range className="bg-brand-500 absolute h-full rounded-full" />
          </Slider.Track>
          <Slider.Thumb
            aria-labelledby={id}
            aria-describedby={description ? descId : undefined}
            aria-valuetext={valueText}
            className={cn(
              'border-brand-500 bg-surface shadow-card block size-5 rounded-full border-2',
              'focus-visible:ring-brand-500/60 transition-transform duration-150 outline-none focus-visible:ring-3',
              'hover:scale-110 reduce-motion:transition-none reduce-motion:hover:scale-100',
            )}
          />
        </Slider.Root>
      </div>
      {description ? (
        <p id={descId} className="text-muted text-xs">
          {description}
        </p>
      ) : null}
    </div>
  );
}
