import type { ReactNode } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { Badge, Button, EmptyState, ProgressBar } from '@/components/ui';
import type { InvoiceStatus } from '@/lib/invoices';
import { formatBRL } from '@/lib/money';
import type { CardUsage } from '@/services/types';

import { INVOICE_STATUS, limitColor } from './card-view';

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const meta = INVOICE_STATUS[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/** Limite com barra do que ainda está disponível: começa cheia e verde e vai esvaziando até o vermelho. */
export function LimitUsage({ usage, compact = false }: { usage: CardUsage; compact?: boolean }) {
  const { card, used, available, usedRatio } = usage;
  const valueText = `${formatBRL(Math.max(available, 0))} disponíveis de ${formatBRL(card.limit)}`;
  return (
    <div className="flex flex-col gap-2">
      {compact ? null : (
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted">Limite disponível</span>
          <span className="tabular font-medium">{Math.max(0, Math.round((1 - usedRatio) * 100))}%</span>
        </div>
      )}
      <ProgressBar
        value={Math.max(available, 0)}
        max={card.limit}
        color={limitColor(1 - usedRatio)}
        size={compact ? 'sm' : 'md'}
        label={`Limite disponível do ${card.nickname}`}
        valueText={valueText}
      />
      <div className="text-muted flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs">
        <span>
          {available >= 0 ? 'Disponível ' : 'Acima do limite '}
          <span className="text-primary tabular font-medium">{formatBRL(Math.abs(available))}</span>
        </span>
        <span>
          Usado <span className="text-primary tabular font-medium">{formatBRL(used)}</span>
        </span>
      </div>
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState
      illustration={<img src={FOX_POSES.worried} alt="" className="w-32" />}
      title={`Não conseguimos carregar ${what}`}
      description="Pode ter sido um soluço do navegador. Tente de novo; seus dados continuam guardados."
      action={<Button onClick={onRetry}>Tentar de novo</Button>}
    />
  );
}

export function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display text-lg font-semibold">
      {children}
    </h2>
  );
}
