import { ArrowRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  CardContent,
  cn,
  CountUp,
  EmptyState,
  PageHeader,
  Skeleton,
  Stagger,
  StaggerItem,
} from '@/components/ui';
import { addMonthsToMonth, formatDate, monthLabel, todayISO } from '@/lib/dates';
import { invoiceMonthForCard } from '@/lib/invoices';
import { formatBRL } from '@/lib/money';
import { useCardUsage, useInvoice } from '@/services/queries';
import type { CardUsage } from '@/services/types';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Card as CardEntity } from '@/types/entities';

import { InvoiceStatusBadge, LimitUsage, LoadError, SectionTitle } from './card-bits';
import { isPayable } from './card-view';
import { CardFormDialog } from './CardFormDialog';
import { CardWallet } from './CardWallet';
import { RemoveCardDialog } from './RemoveCardDialog';

/** /cartoes: wallet com os cartões, fatura atual e limite de cada um (§4.2). */
export function CardsPage() {
  const usage = useCardUsage();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CardEntity | undefined>(undefined);
  const [removing, setRemoving] = useState<CardEntity | null>(null);
  const walletRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionEffective();

  const items = usage.data ?? [];
  const activeIndex = Math.max(
    0,
    items.findIndex((u) => u.card.id === activeId),
  );
  const selected = items[activeIndex];

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };

  const header = (
    <PageHeader
      title="Cartões"
      description="Faturas, limite e parcelas de cada cartão, num lugar só."
      actions={
        <Button icon={<Plus />} onClick={openCreate}>
          Novo cartão
        </Button>
      }
    />
  );

  let body;
  if (usage.isPending) {
    body = <CardsSkeleton />;
  } else if (usage.isError) {
    body = <LoadError what="seus cartões" onRetry={() => void usage.refetch()} />;
  } else if (!selected) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.sleeping} alt="" className="w-40" />}
        title="Nenhum cartão por aqui ainda"
        description="Cadastre um cartão para acompanhar a fatura, o limite e as parcelas futuras. Só pedimos os 4 últimos dígitos."
        action={
          <Button icon={<Plus />} onClick={openCreate}>
            Cadastrar meu primeiro cartão
          </Button>
        }
      />
    );
  } else {
    body = (
      <>
        <section
          ref={walletRef}
          aria-label="Cartão selecionado"
          className="grid scroll-mt-24 gap-8 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start"
        >
          <CardWallet
            cards={items.map((u) => u.card)}
            active={activeIndex}
            onActiveChange={(index) => {
              setActiveId(items[index]?.card.id ?? null);
            }}
          />
          <CardSummary
            usage={selected}
            onEdit={() => {
              setEditing(selected.card);
              setFormOpen(true);
            }}
            onRemove={() => {
              setRemoving(selected.card);
            }}
          />
        </section>

        <section aria-labelledby="todos-os-cartoes" className="flex flex-col gap-4">
          <SectionTitle id="todos-os-cartoes">Todos os cartões</SectionTitle>
          <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((u, index) => (
              <StaggerItem key={u.card.id}>
                <CardListItem
                  usage={u}
                  active={index === activeIndex}
                  onSelect={() => {
                    setActiveId(u.card.id);
                    walletRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                  }}
                />
              </StaggerItem>
            ))}
          </Stagger>
        </section>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {header}
      {body}
      <CardFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        card={editing}
        onSaved={(card) => {
          setActiveId(card.id);
        }}
      />
      <RemoveCardDialog
        card={removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        onRemoved={() => {
          setActiveId(null);
        }}
      />
    </div>
  );
}

function CardSummary({ usage, onEdit, onRemove }: { usage: CardUsage; onEdit: () => void; onRemove: () => void }) {
  const { card } = usage;
  const currentMonth = invoiceMonthForCard(todayISO(), card);
  const current = useInvoice(card.id, currentMonth);
  const previous = useInvoice(card.id, addMonthsToMonth(currentMonth, -1));

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <div>
          <h2 className="font-display text-xl font-semibold">{card.nickname}</h2>
          <p className="text-muted text-sm">
            {card.bank} · final {card.last4}
          </p>
        </div>

        <div aria-busy={current.isPending} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted text-sm">Fatura atual · {monthLabel(currentMonth)}</span>
            {current.data ? <InvoiceStatusBadge status={current.data.status} /> : null}
          </div>
          {current.data ? (
            <>
              <CountUp
                value={current.data.total}
                format={formatBRL}
                className="font-display tabular text-3xl font-semibold"
              />
              <p className="text-muted text-sm">
                Fecha em {formatDate(current.data.closingDate)} · vence em {formatDate(current.data.dueDate)}
              </p>
            </>
          ) : current.isError ? (
            <p className="text-danger-text text-sm">Não conseguimos carregar a fatura agora.</p>
          ) : (
            <>
              <Skeleton className="h-9 w-40" />
              <Skeleton className="h-4 w-56" />
            </>
          )}
        </div>

        {previous.data && isPayable(previous.data) ? (
          <div
            className={cn(
              'rounded-input flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm',
              previous.data.status === 'overdue' ? 'bg-danger/12' : 'bg-warning/12',
            )}
          >
            <p>
              <span className="font-medium">Fatura de {monthLabel(previous.data.month)} fechada:</span>{' '}
              <span className="tabular">{formatBRL(previous.data.total)}</span>, vence em{' '}
              {formatDate(previous.data.dueDate)}.
            </p>
            <InvoiceStatusBadge status={previous.data.status} />
          </div>
        ) : null}

        <LimitUsage usage={usage} />

        <div className="flex flex-wrap gap-2">
          <Button asChild icon={<ArrowRight />}>
            <Link to={`/cartoes/${card.id}`}>Ver faturas e compras</Link>
          </Button>
          <Button variant="secondary" icon={<Pencil />} onClick={onEdit}>
            Editar
          </Button>
          <Button variant="ghost" icon={<Trash2 />} onClick={onRemove}>
            Remover
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CardListItem({ usage, active, onSelect }: { usage: CardUsage; active: boolean; onSelect: () => void }) {
  const { card } = usage;
  const invoice = useInvoice(card.id, invoiceMonthForCard(todayISO(), card));
  return (
    <Card interactive className={cn('h-full', active && 'border-brand-500/60')}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className="rounded-card focus-visible:ring-brand-500 flex h-full w-full flex-col gap-3 p-4 text-left outline-none focus-visible:ring-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{card.nickname}</p>
            <p className="text-muted text-xs">final {card.last4}</p>
          </div>
          {invoice.data ? <InvoiceStatusBadge status={invoice.data.status} /> : <Skeleton className="h-5 w-16" />}
        </div>
        <p className="text-sm">
          <span className="text-muted">Fatura atual </span>
          <span className="tabular font-semibold">{invoice.data ? formatBRL(invoice.data.total) : '—'}</span>
        </p>
        <LimitUsage usage={usage} compact />
      </button>
    </Card>
  );
}

function CardsSkeleton() {
  return (
    <div aria-busy className="grid gap-8 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <span className="sr-only">Carregando seus cartões…</span>
      <Skeleton className="rounded-card mx-auto aspect-[1.586] w-full max-w-sm" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-10 w-64" />
      </div>
    </div>
  );
}
