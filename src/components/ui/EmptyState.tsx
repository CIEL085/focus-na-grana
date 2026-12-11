import type { ReactNode } from 'react';

import { cn } from './cn';

interface EmptyStateProps {
  /** Ilustração opcional (ex.: o Fox `sleeping` ou `searching`). */
  illustration?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Ação principal (ex.: <Button>Cadastrar cartão</Button>). */
  action?: ReactNode;
  className?: string;
}

/** Casca de estado vazio: ilustração, título, texto e ação. */
export function EmptyState({ illustration, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {illustration ? <div className="mb-5 flex max-w-40 items-center justify-center">{illustration}</div> : null}
      <h2 className="font-display text-lg leading-snug font-semibold text-balance">{title}</h2>
      {description ? (
        <p className="text-muted mt-2 max-w-[42ch] text-sm leading-relaxed text-pretty">{description}</p>
      ) : null}
      {action ? <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
