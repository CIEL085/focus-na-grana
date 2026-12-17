import { ArrowLeft, Pencil, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { CreditCard3D } from '@/components/card3d';
import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  cn,
  CountUp,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@/components/ui';
import { formatDate, monthLabel, monthLabelShort, todayISO } from '@/lib/dates';
import { invoiceMonthForCard } from '@/lib/invoices';
import { formatBRL } from '@/lib/money';
import { useCardUsage, useCategories, useInvoice, useInvoices } from '@/services/queries';
import type { CardUsage, Invoice } from '@/services/types';
import type { Category } from '@/types/entities';

import { InvoiceStatusBadge, LimitUsage, LoadError, SectionTitle } from './card-bits';
import { groupByDay, INVOICE_STATUS, invoiceWindow, isPayable, spendingByCategory } from './card-view';
import { CardFormDialog } from './CardFormDialog';
import { CategoryBreakdown } from './CategoryBreakdown';
import { PayInvoiceDialog } from './PayInvoiceDialog';
import { RemoveCardDialog } from './RemoveCardDialog';

const backLink = (
  <Link
    to="/cartoes"
    className="text-muted hover:text-primary focus-visible:ring-brand-500 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm outline-none focus-visible:ring-2"
  >
    <ArrowLeft aria-hidden className="size-4" /> Cartões
  </Link>
);

/** /cartoes/:id: faturas (atual, anteriores e futuras), limite, compras por categoria e linha do tempo. */
export function CardDetailPage() {
  const { id } = useParams();
  // A lista já vem em cache da /cartoes; cartão ausente vira "não encontrado" na hora (sem esperar retentativas)
  const usage = useCardUsage();
  const entry = usage.data?.find((u) => u.card.id === id);

  if (usage.isPending) return <DetailSkeleton />;
  if (usage.isError) return <LoadError what="este cartão" onRetry={() => void usage.refetch()} />;
  if (!entry) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <EmptyState
          illustration={<img src={FOX_POSES.searching} alt="" className="w-36" />}
          title="Não encontramos esse cartão"
          description="Ele pode ter sido removido ou o link está diferente. Seus outros cartões continuam lá."
          action={
            <Button asChild>
              <Link to="/cartoes">Ver meus cartões</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <CardDetail usage={entry} />;
}

function CardDetail({ usage }: { usage: CardUsage }) {
  const { card, currentInvoiceMonth: currentMonth } = usage;
  const navigate = useNavigate();
  const list = useInvoices(card.id);
  const current = useInvoice(card.id, currentMonth);
  const categories = useCategories({ includeArchived: true });
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [editOpen, setEditOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [paying, setPaying] = useState<Invoice | null>(null);

  const invoices = list.data && current.data ? invoiceWindow(list.data, current.data) : [];
  const selected = invoices.find((i) => i.month === selectedMonth) ?? current.data;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        back={backLink}
        title={card.nickname}
        description={`${card.bank} · final ${card.last4}`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Pencil />}
              onClick={() => {
                setEditOpen(true);
              }}
            >
              Editar
            </Button>
            <Button
              variant="ghost"
              icon={<Trash2 />}
              onClick={() => {
                setRemoving(true);
              }}
            >
              Remover
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          <div className="mx-auto w-full max-w-sm">
            <CreditCard3D card={card} />
          </div>
          <Card>
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-muted text-sm">Limite disponível</span>
                <CountUp
                  value={Math.max(0, usage.available)}
                  format={formatBRL}
                  className="font-display tabular text-2xl font-semibold"
                />
              </div>
              <LimitUsage usage={usage} compact />
              <p className="text-muted text-xs">
                Limite total {formatBRL(card.limit)}. Parcelas futuras de compras já feitas também ocupam o limite.
              </p>
            </CardContent>
          </Card>
        </div>

        <section aria-labelledby="faturas" className="flex min-w-0 flex-col gap-4">
          <SectionTitle id="faturas">Faturas</SectionTitle>
          {list.isError || current.isError ? (
            <LoadError
              what="as faturas"
              onRetry={() => {
                void list.refetch();
                void current.refetch();
              }}
            />
          ) : !selected ? (
            <div aria-busy className="flex flex-col gap-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : (
            <>
              <InvoicePicker
                invoices={invoices}
                selected={selected.month}
                currentMonth={currentMonth}
                onSelect={setSelectedMonth}
              />
              <InvoiceDetail
                invoice={selected}
                isCurrent={selected.month === currentMonth}
                isOpenNow={selected.month === invoiceMonthForCard(todayISO(), card)}
                onPay={() => {
                  setPaying(selected);
                }}
              />
            </>
          )}
        </section>
      </div>

      {selected ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <PanelTitle>Compras por categoria</PanelTitle>
            </CardHeader>
            <CardContent>
              {categories.isPending ? (
                <Skeleton className="h-32 w-full" />
              ) : (
                <CategoryBreakdown slices={spendingByCategory(selected.transactions, categories.data ?? [])} />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <PanelTitle>Linha do tempo</PanelTitle>
            </CardHeader>
            <CardContent>
              <Timeline invoice={selected} categories={categories.data ?? []} />
            </CardContent>
          </Card>
        </div>
      ) : null}

      <CardFormDialog open={editOpen} onOpenChange={setEditOpen} card={card} />
      <RemoveCardDialog
        card={removing ? card : null}
        onOpenChange={setRemoving}
        onRemoved={() => void navigate('/cartoes')}
      />
      <PayInvoiceDialog
        card={card}
        invoice={paying}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      />
    </div>
  );
}

function InvoicePicker({
  invoices,
  selected,
  currentMonth,
  onSelect,
}: {
  invoices: Invoice[];
  selected: string;
  currentMonth: string;
  onSelect: (month: string) => void;
}) {
  return (
    <ul aria-label="Escolha a fatura" className="-mx-1 flex gap-2 overflow-x-auto px-1 pt-1 pb-2">
      {invoices.map((invoice) => {
        const active = invoice.month === selected;
        return (
          <li key={invoice.month} className="shrink-0">
            <button
              type="button"
              aria-pressed={active}
              aria-label={`${monthLabel(invoice.month)}: ${INVOICE_STATUS[invoice.status].label}, ${formatBRL(invoice.total)}`}
              onClick={() => {
                onSelect(invoice.month);
              }}
              className={cn(
                'rounded-input border-border bg-surface flex min-w-28 flex-col items-start gap-0.5 border px-3 py-2 text-left',
                'hover:border-brand-500/50 focus-visible:ring-brand-500 transition-colors outline-none focus-visible:ring-3',
                active && 'border-brand-500 bg-brand-500/10',
              )}
            >
              <span className="text-muted text-xs capitalize">
                {monthLabelShort(invoice.month)}
                {invoice.month === currentMonth ? ' · atual' : ''}
              </span>
              <span className="tabular text-sm font-semibold">{formatBRL(invoice.total)}</span>
              <span className={cn('text-xs', statusTextClass[invoice.status])}>
                {INVOICE_STATUS[invoice.status].label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const statusTextClass: Record<Invoice['status'], string> = {
  open: 'text-info-text',
  closed: 'text-warning-text',
  overdue: 'text-danger-text',
  paid: 'text-success-text',
  empty: 'text-muted',
};

function InvoiceDetail({
  invoice,
  isCurrent,
  isOpenNow,
  onPay,
}: {
  invoice: Invoice;
  isCurrent: boolean;
  /** É a fatura que ainda está recebendo compras hoje (pode não ser a "atual": a atual é a próxima a vencer). */
  isOpenNow: boolean;
  onPay: () => void;
}) {
  const installments = invoice.transactions.filter((t) => (t.installment?.total ?? 1) > 1);
  const installmentsTotal = installments.reduce((sum, t) => sum + t.amount, 0);
  const future = invoice.status === 'open' && !isCurrent;

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-muted text-sm first-letter:uppercase">
              {monthLabel(invoice.month)}
              {isCurrent ? ' · fatura atual' : isOpenNow ? ' · fatura aberta' : future ? ' · fatura futura' : ''}
            </p>
            <CountUp
              value={invoice.total}
              format={formatBRL}
              className="font-display tabular mt-1 block text-3xl font-semibold"
            />
          </div>
          <InvoiceStatusBadge status={invoice.status} />
        </div>

        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted">Fechamento</dt>
            <dd className="tabular font-medium">{formatDate(invoice.closingDate)}</dd>
          </div>
          <div>
            <dt className="text-muted">Vencimento</dt>
            <dd className="tabular font-medium">{formatDate(invoice.dueDate)}</dd>
          </div>
          {installments.length > 0 ? (
            <div>
              <dt className="text-muted">Em parcelas</dt>
              <dd className="tabular font-medium">
                {formatBRL(installmentsTotal)} ({installments.length})
              </dd>
            </div>
          ) : null}
        </dl>

        {future ? (
          <p className="text-muted text-sm">
            Por enquanto só aparecem as parcelas de compras já feitas; novas compras ainda podem entrar aqui.
          </p>
        ) : null}

        {invoice.payment ? (
          <p className="bg-success/12 text-success-text rounded-input px-3 py-2 text-sm">
            Paga em {formatDate(invoice.payment.date)} · {formatBRL(invoice.payment.amount)}
          </p>
        ) : null}

        {isPayable(invoice) ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={<Wallet />} onClick={onPay}>
              Pagar fatura
            </Button>
            {invoice.status === 'overdue' ? (
              <span className="text-danger-text text-sm">Venceu em {formatDate(invoice.dueDate)}: bora acertar?</span>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Timeline({ invoice, categories }: { invoice: Invoice; categories: Category[] }) {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const groups = groupByDay(invoice.transactions);
  if (groups.length === 0) return <p className="text-muted text-sm">Nenhuma compra nesta fatura ainda.</p>;

  return (
    <ol className="flex flex-col gap-5">
      {groups.map((group) => (
        <li key={group.date} className="border-border relative border-l pl-4">
          <span aria-hidden className="bg-brand-500 absolute top-1.5 -left-[4.5px] size-2 rounded-full" />
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold">{formatDate(group.date, "d 'de' MMMM")}</h3>
            <span className="text-muted tabular text-xs">{formatBRL(group.total)}</span>
          </div>
          <ul className="mt-2 flex flex-col gap-2">
            {group.transactions.map((tx) => (
              <li key={tx.id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate">{tx.description}</p>
                  <p className="text-muted flex flex-wrap items-center gap-2 text-xs">
                    {names.get(tx.categoryId) ?? 'Sem categoria'}
                    {tx.installment && tx.installment.total > 1 ? (
                      <Badge>
                        Parcela {tx.installment.n} de {tx.installment.total}
                      </Badge>
                    ) : null}
                  </p>
                </div>
                <span className="tabular shrink-0 font-medium">{formatBRL(tx.amount)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

// Não usa <CardTitle>: o `text-base` dele colide com a cor `base` do tema (vira texto quase preto no escuro)
function PanelTitle({ children }: { children: string }) {
  return <h3 className="font-display text-[1rem] leading-tight font-semibold">{children}</h3>;
}

function DetailSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-8">
      <span className="sr-only">Carregando o cartão…</span>
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Skeleton className="rounded-card aspect-[1.586] w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </div>
  );
}
