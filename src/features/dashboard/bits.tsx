import type { UseQueryResult } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { Button, Card, CardContent, cn } from '@/components/ui';

interface SectionCardProps {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Bloco do Dashboard: card com título (h2) que nomeia a região. */
export function SectionCard({ title, description, action, className, children }: SectionCardProps) {
  const id = useId();
  return (
    <Card className={cn('flex flex-col', className)}>
      <section aria-labelledby={id} className="flex flex-1 flex-col">
        <CardContent className="flex flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <h2 id={id} className="font-display text-base font-semibold">
                {title}
              </h2>
              {description ? <p className="text-muted text-sm">{description}</p> : null}
            </div>
            {action}
          </div>
          {children}
        </CardContent>
      </section>
    </Card>
  );
}

/** Carregando / erro / dados de uma consulta, com o esqueleto e o erro do tamanho do bloco. */
export function Loadable<T>({
  query,
  skeleton,
  what,
  children,
}: {
  query: Pick<UseQueryResult<T>, 'data' | 'isError' | 'refetch'>;
  skeleton: ReactNode;
  what: string;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 py-2">
        <p className="text-muted text-sm">Não conseguimos carregar {what} agora. Seus dados continuam guardados.</p>
        <Button size="sm" variant="secondary" icon={<RotateCcw />} onClick={() => void query.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  return (
    <div aria-busy className="flex flex-col gap-3">
      <span className="sr-only">Carregando {what}…</span>
      {skeleton}
    </div>
  );
}
