import { useState } from 'react';

import { cn } from '@/components/ui';
import { useMascotStore } from '@/stores/mascot';
import type { MascotState } from '@/types';

import { TIPS } from './tips';

const STATES = Object.keys(TIPS) as MascotState[];

/** Painel de cenários do Fox. Só em dev (o chamador checa `import.meta.env.DEV`): força cada estado. */
export function MascotDevPanel({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const override = useMascotStore((s) => s.devOverride);
  const setDevOverride = useMascotStore((s) => s.setDevOverride);

  return (
    <div className={cn('pointer-events-auto flex w-max flex-col-reverse items-end text-xs', className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        className="border-border-control bg-elevated text-muted hover:text-primary rounded-full border px-2 py-1 whitespace-nowrap"
      >
        Cenários do Fox (dev)
      </button>
      {open ? (
        <div className="border-border bg-elevated shadow-elevated mb-1 flex w-52 flex-wrap gap-1 rounded-card border p-2">
          {STATES.map((state) => (
            <button
              key={state}
              type="button"
              aria-pressed={override === state}
              onClick={() => {
                setDevOverride(override === state ? null : state);
              }}
              className={cn(
                'border-border-control rounded-full border px-2 py-0.5',
                override === state ? 'bg-brand-500 text-on-brand' : 'text-muted hover:text-primary',
              )}
            >
              {state}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setDevOverride(null);
            }}
            className="text-brand-text px-2 py-0.5 underline"
          >
            limpar
          </button>
        </div>
      ) : null}
    </div>
  );
}
