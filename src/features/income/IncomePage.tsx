import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Pie, PieChart, ResponsiveContainer, Tooltip, type TooltipContentProps } from 'recharts';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { spendingByCategory, type CategorySlice } from '@/features/cards/card-view';
import { PayDialog, type PayRequest } from '@/features/transactions/PayDialog';
import { RemoveTransactionDialog } from '@/features/transactions/RemoveTransactionDialog';
import { TransactionFormDialog } from '@/features/transactions/TransactionFormDialog';
import { useLookups } from '@/features/transactions/lookups';
import { TransactionListHeader, TransactionRow } from '@/features/transactions/TransactionRow';
import { formatDate, monthLabel } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { useMarkPaid, useMarkPending, useTransactions } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Transaction } from '@/types/entities';

/** /ganhos (§4.5): ganhos fixos e variáveis, previsto × recebido e a composição da renda. */
export function IncomePage() {
  const month = usePeriod((s) => s.month);
  const list = useTransactions({ month, kind: 'income' });
  const lookups = useLookups();
  const markPaid = useMarkPaid();
  const markPending = useMarkPending();
  const { reactTo } = useMascot();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [removing, setRemoving] = useState<Transaction | null>(null);
  const [paying, setPaying] = useState<PayRequest | null>(null);

  const openCreate = () => {
    setEditing(undefined);
    setFormOpen(true);
  };
  const rowActions = {
    onEdit: (tx: Transaction) => {
      setEditing(tx);
      setFormOpen(true);
    },
    onRemove: setRemoving,
    onMarkPaid: (tx: Transaction) => {
      setPaying({
        title: `Recebi ${tx.description}`,
        description: `Estava previsto para ${formatDate(tx.date)}.`,
        amount: tx.amount,
        accountId: tx.accountId,
        accountLabel: 'Entrou na conta',
        confirmLabel: 'Marcar como recebido',
        doneLabel: 'Recebido!',
        onConfirm: async (accountId) => {
          await markPaid.mutateAsync({ id: tx.id, input: { accountId } });
          reactTo('happy', `${formatBRL(tx.amount)} na conta! Que tal já separar um pedaço para as metas?`);
        },
      });
    },
    onMarkPending: (tx: Transaction) => {
      void markPending.mutateAsync(tx.id);
    },
  };

  const header = (
    <PageHeader
      title="Ganhos"
      description="Salário, freelas e extras: o que já entrou e o que ainda vem."
      actions={
        <Button icon={<Plus />} onClick={openCreate}>
          Novo ganho
        </Button>
      }
    />
  );

  let body;
  if (list.isPending) {
    body = (
      <div aria-busy className="grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <span className="sr-only">Carregando seus ganhos…</span>
        <Skeleton className="rounded-card h-72" />
        <Skeleton className="rounded-card h-72" />
      </div>
    );
  } else if (list.isError) {
    body = <LoadError what="seus ganhos" onRetry={() => void list.refetch()} />;
  } else if (list.data.length === 0) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.sleeping} alt="" className="w-40" />}
        title={`Nenhum ganho em ${monthLabel(month)}`}
        description="Lance o salário com repetição mensal e eu já deixo os próximos meses previstos."
        action={
          <Button icon={<Plus />} onClick={openCreate}>
            Lançar um ganho
          </Button>
        }
      />
    );
  } else {
    const items = [...list.data].sort((a, b) => a.date.localeCompare(b.date));
    const sum = (txs: Transaction[]) => txs.reduce((s, tx) => s + tx.amount, 0);
    const received = sum(items.filter((tx) => tx.status === 'paid'));
    const total = sum(items);
    const fixed = items.filter((tx) => tx.recurrence !== undefined);
    const variable = items.filter((tx) => tx.recurrence === undefined);
    const slices = spendingByCategory(items, [...lookups.categories.values()]);

    body = (
      <>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: `Previsto em ${monthLabel(month)}`, value: total, className: '' },
            { label: 'Já recebido', value: received, className: 'text-success-text' },
            { label: 'Ainda a receber', value: total - received, className: '' },
          ].map((item) => (
            <Card key={item.label} className="px-4 py-3">
              <dt className="text-muted text-xs">{item.label}</dt>
              <dd className={cn('font-display tabular mt-1 text-xl font-semibold', item.className)}>
                {formatBRL(item.value)}
              </dd>
            </Card>
          ))}
        </dl>

        <div className="grid items-start gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>De onde vem a renda</CardTitle>
            </CardHeader>
            <CardContent>
              <IncomeDonut slices={slices} total={total} fixedTotal={sum(fixed)} />
            </CardContent>
          </Card>

          <div className="flex flex-col gap-6">
            {[
              { title: 'Fixos (repetem todo mês)', txs: fixed },
              { title: 'Variáveis', txs: variable },
            ].map((section) =>
              section.txs.length > 0 ? (
                <section key={section.title} aria-label={section.title}>
                  <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
                    <h2 className="font-display text-lg font-semibold">{section.title}</h2>
                    <span className="tabular text-muted text-sm">{formatBRL(sum(section.txs))}</span>
                  </div>
                  <TransactionListHeader />
                  <Card>
                    <ul className="divide-border divide-y">
                      {section.txs.map((tx) => (
                        <TransactionRow key={tx.id} tx={tx} lookups={lookups} showDate {...rowActions} />
                      ))}
                    </ul>
                  </Card>
                </section>
              ) : null,
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      {body}
      <TransactionFormDialog open={formOpen} onOpenChange={setFormOpen} kind="income" transaction={editing} />
      <RemoveTransactionDialog
        transaction={removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      />
      <PayDialog
        request={paying}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      />
    </div>
  );
}

/** Rosca por categoria (cor do dado) com a lista ao lado servindo de resumo acessível. */
function IncomeDonut({ slices, total, fixedTotal }: { slices: CategorySlice[]; total: number; fixedTotal: number }) {
  const reduced = useReducedMotionEffective();
  const pct = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
  return (
    <div className="flex flex-col gap-5">
      <div aria-hidden className="relative mx-auto h-48 w-48">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices.map((s) => ({ ...s, fill: s.color }))}
              dataKey="total"
              nameKey="name"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={slices.length > 1 ? 2 : 0}
              stroke="var(--bg-surface)"
              isAnimationActive={!reduced}
              animationDuration={400}
            />
            <Tooltip content={(props: TooltipContentProps) => <SliceTooltip {...props} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-muted text-xs">Total</p>
            <p className="font-display tabular text-lg font-semibold">{formatBRL(total)}</p>
          </div>
        </div>
      </div>
      <p className="text-muted text-sm">
        {pct(fixedTotal)}% da renda do mês é fixa; {100 - pct(fixedTotal)}% vem de ganhos variáveis.
      </p>
      <ul className="divide-border flex flex-col divide-y text-sm">
        {slices.map((s) => (
          <li key={s.categoryId} className="flex items-center gap-3 py-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="text-muted tabular text-xs">{pct(s.total)}%</span>
            <span className="tabular w-28 text-right font-medium">{formatBRL(s.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SliceTooltip({ active, payload }: TooltipContentProps) {
  const slice = payload[0]?.payload as CategorySlice | undefined;
  if (!active || !slice) return null;
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="font-medium">{slice.name}</p>
      <p className="tabular text-muted">{formatBRL(slice.total)}</p>
    </div>
  );
}
