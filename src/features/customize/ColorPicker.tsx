import { Check } from 'lucide-react';
import { useId, useState } from 'react';

import { cn, Input } from '@/components/ui';

import { fadingTheme, normalizeHex, readableInk, SUGGESTED_COLORS } from './color';

interface ColorPickerProps {
  /** Sempre "#RRGGBB" válido. */
  value: string;
  onChange: (color: string) => void;
  /** Nome do grupo de rádios (precisa ser único no formulário). */
  name: string;
  legend?: string;
}

/** Paleta sugerida (rádios) + hex livre validado + seletor nativo. Só repassa cores válidas. */
export function ColorPicker({ value, onChange, name, legend = 'Cor' }: ColorPickerProps) {
  const hexId = useId();
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  // Valor mudou por fora (paleta, seletor nativo): o campo de texto acompanha.
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }
  const invalid = normalizeHex(text) === null;
  const fading = invalid ? null : fadingTheme(value);

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_COLORS.map((color) => {
          const checked = value.toUpperCase() === color;
          return (
            <label key={color} className="cursor-pointer" title={color}>
              <input
                type="radio"
                name={name}
                value={color}
                checked={checked}
                onChange={() => {
                  onChange(color);
                }}
                className="peer sr-only"
                aria-label={`Cor ${color}`}
              />
              <span
                className={cn(
                  'border-border-control grid size-8 place-items-center rounded-full border',
                  'peer-checked:ring-brand-500 peer-checked:ring-offset-elevated peer-checked:ring-2 peer-checked:ring-offset-2',
                  'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
                )}
                style={{ backgroundColor: color, color: readableInk(color) }}
              >
                {checked ? <Check aria-hidden className="size-4" /> : null}
              </span>
            </label>
          );
        })}
      </div>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={hexId} className="text-muted mb-1 block text-xs">
            Ou digite o hex
          </label>
          <Input
            id={hexId}
            value={text}
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            className="tabular font-mono uppercase"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${hexId}-erro` : fading ? `${hexId}-aviso` : undefined}
            onChange={(event) => {
              setText(event.target.value);
              const hex = normalizeHex(event.target.value);
              if (hex) {
                setLastValue(hex);
                onChange(hex);
              }
            }}
            onBlur={() => {
              const hex = normalizeHex(text);
              if (hex) setText(hex);
            }}
          />
          {invalid ? (
            <p id={`${hexId}-erro`} className="text-danger-text mt-1 text-xs">
              Use o formato #RRGGBB, por exemplo #FF5722. Mantive a última cor válida.
            </p>
          ) : null}
          {fading ? (
            <p id={`${hexId}-aviso`} className="text-warning-text mt-1 text-xs">
              Essa cor quase some no tema {fading}.
            </p>
          ) : null}
        </div>
        <label className="mt-5 cursor-pointer" title="Escolher em um seletor">
          <span className="sr-only">Escolher a cor em um seletor</span>
          <input
            type="color"
            value={value.toLowerCase()}
            onChange={(event) => {
              const hex = normalizeHex(event.target.value);
              if (hex) onChange(hex);
            }}
            className="border-border-control rounded-input bg-surface h-10 w-12 cursor-pointer border p-1"
          />
        </label>
      </div>
    </fieldset>
  );
}
