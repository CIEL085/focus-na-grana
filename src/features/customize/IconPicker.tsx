import { Search } from 'lucide-react';
import { useId, useState } from 'react';

import { cn, Input } from '@/components/ui';

import { iconLabel, searchIcons } from './category-icons';

interface IconPickerProps {
  value: string;
  onChange: (icon: string) => void;
  name: string;
}

/** Busca + grade de ícones (rádios: setas navegam, espaço escolhe). O escolhido continua visível na legenda. */
export function IconPicker({ value, onChange, name }: IconPickerProps) {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const results = searchIcons(query);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        Ícone <span className="text-muted font-normal">· {iconLabel(value)}</span>
      </legend>
      <label htmlFor={searchId} className="sr-only">
        Buscar ícone
      </label>
      <Input
        id={searchId}
        type="search"
        leading={<Search />}
        placeholder="Buscar: mercado, pet, viagem…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
      />
      <p className="sr-only" aria-live="polite">
        {results.length === 1 ? '1 ícone encontrado' : `${results.length} ícones encontrados`}
      </p>
      {results.length === 0 ? (
        <p className="text-muted py-4 text-center text-sm">Nenhum ícone com esse nome. Tente outra palavra.</p>
      ) : (
        <div className="grid max-h-48 grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 overflow-y-auto p-1">
          {results.map(({ name: iconName, label, Icon }) => (
            <label key={iconName} className="relative cursor-pointer" title={label}>
              <input
                type="radio"
                name={name}
                value={iconName}
                checked={value === iconName}
                onChange={() => {
                  onChange(iconName);
                }}
                className="peer sr-only"
                aria-label={label}
              />
              <span
                className={cn(
                  'rounded-input border-border text-primary flex aspect-square items-center justify-center border',
                  'hover:border-brand-500/50 transition-colors duration-150',
                  'peer-checked:border-brand-500 peer-checked:bg-brand-500/14',
                  'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
                )}
              >
                <Icon aria-hidden className="size-4.5" />
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
