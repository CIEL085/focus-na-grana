import type { ReactNode } from 'react';

import { cn } from './cn';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Botões à direita (no celular quebram para baixo do título). */
  actions?: ReactNode;
  /** Conteúdo acima do título (ex.: link "voltar"). */
  back?: ReactNode;
  className?: string;
}

/** Cabeçalho padrão de tela: título (h1), descrição e ações. */
export function PageHeader({ title, description, actions, back, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-4', className)}>
      {/* O título ocupa a linha toda quando as ações não cabem ao lado; aí elas quebram para baixo */}
      <div className="flex min-w-[min(100%,22rem)] flex-1 flex-col gap-1.5">
        {back}
        <h1 className="font-display text-2xl leading-tight font-semibold tracking-[-0.02em] text-balance sm:text-3xl">
          {title}
        </h1>
        {description ? <p className="text-muted max-w-[65ch] text-sm leading-relaxed">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
