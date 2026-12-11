import { CalendarDays, List, Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  PageHeader,
  ProgressBar,
  SegmentedControl,
  Skeleton,
  Stagger,
  StaggerItem,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { groupByDay } from '@/features/cards/card-view';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { PayDialog, type PayRequest } from '@/features/transactions/PayDialog';
import { RemoveTransactionDialog } from '@/features/transactions/RemoveTransactionDialog';
import { TransactionFormDialog } from '@/features/transactions/TransactionFormDialog';
import { useLookups } from '@/features/transactions/lookups';
import { TransactionListHeader, TransactionRow } from '@/features/transactions/TransactionRow';
import { canMarkPaid, statusMeta } from '@/features/transactions/transaction-view';
import { debtRemaining } from '@/lib/balances';
import { formatDate, monthLabel, todayISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { ServiceError } from '@/services/errors';
import {
  useDebtInstallments,
  useDebts,
  useMarkPaid,
  useMarkPending,
  usePayInstallment,
  useRemoveDebt,
  useTransactions,
} from '@/services/queries';
import { usePeriod } from '@/stores/period';
import type { Debt, Transaction, YearMonth } from '@/types/entities';

import { DebtFormDialog } from './DebtFormDialog';
import { DEBT_TYPE_LABEL, debtRemovalSummary, monthGrid } from './fixed-view';

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DOT_TONE = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  neutral: 'bg-muted',
};

/** /fixas (§4.3): contas do mês (lista e calendário) e dívidas com parcelas e saldo devedor. */
export function FixedPage() {
  const month = usePeriod((s) => s.month);
  const [tab, setTab] = useState('contas');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [removing, setRemoving] = useState<Transaction | null>(null);
  const [paying, setPaying] = useState<PayRequest | null>(null);
  const [debtForm, setDebtForm] = useState<Debt | 'new' | null>(null);
  const [removingDebt, setRemovingDebt] = useState<Debt | null>(null);
  const bills = useTransactions({ month, kind: 'fixed' });
  const markPaid = useMarkPaid();
  const markPending = useMarkPending();
  const payInstallment = usePayInstallment();

  const payBill = (tx: Transaction) => {
    setPaying({
      title: `Pagar ${tx.description}`,
      description: `Vencimento em ${formatDate(tx.date)}.`,
      amount: tx.amount,
      accountId: tx.accountId,
      accountLabel: 'Paguei com a conta',
      confirmLabel: 'Marcar como pago',
      doneLabel: 'Conta paga!',
      onConfirm: (accountId) => markPaid.mutateAsync({ id: tx.id, input: { accountId } }),
    });
  };
  const rowActions = {
    onEdit: (tx: Transaction) => {
      setEditing(tx);
      setFormOpen(true);
    },
    onRemove: setRemoving,
    onMarkPaid: payBill,
    onMarkPending: (tx: Transaction) => {
      void markPending.mutateAsync(tx.id);
    },
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Despesas fixas e dívidas"
        description="Contas que voltam todo mês, parcelamentos e financiamentos, com o que já foi pago."
        actions={
          tab === 'dividas' ? (
            <Button
              icon={<Plus />}
              onClick={() => {
                setDebtForm('new');
              }}
            >
              Nova dívida
            </Button>
          ) : (
            <Button
              icon={<Plus />}
              onClick={() => {
                setEditing(undefined);
                setFormOpen(true);
              }}
            >
              Nova conta fixa
            </Button>
          )
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="contas">Contas de {monthLabel(month)}</TabsTrigger>
          <TabsTrigger value="dividas">Dívidas e financiamentos</TabsTrigger>
        </TabsList>

        <TabsContent value="contas" className="flex flex-col gap-5">
          {bills.isPending ? (
            <Skeleton className="rounded-card h-64" />
          ) : bills.isError ? (
            <LoadError what="suas contas fixas" onRetry={() => void bills.refetch()} />
          ) : bills.data.length === 0 ? (
            <EmptyState
              illustration={<img src={FOX_POSES.sleeping} alt="" className="w-40" />}
              title={`Nenhuma conta fixa em ${monthLabel(month)}`}
              description="Cadastre aluguel, internet ou streaming com repetição mensal e eu lanço os próximos meses para você."
              action={
                <Button
                  icon={<Plus />}
                  onClick={() => {
                    setEditing(undefined);
                    setFormOpen(true);
                  }}
                >
                  Cadastrar conta fixa
                </Button>
              }
            />
          ) : (
            <>
              <BillsSummary bills={bills.data} />
              <SegmentedControl
                label="Visão"
                size="sm"
                value={view}
                onValueChange={setView}
                options={[
                  { value: 'list', label: 'Lista', icon: <List /> },
                  { value: 'calendar', label: 'Calendário', icon: <CalendarDays /> },
                ]}
                className="self-start"
              />
              {view === 'list' ? (
                <BillsList bills={bills.data} rowActions={rowActions} />
              ) : (
                <BillsCalendar
                  month={month}
                  bills={bills.data}
                  onPick={(tx) => {
                    if (canMarkPaid(tx)) payBill(tx);
                    else rowActions.onEdit(tx);
                  }}
                  rowActions={rowActions}
                />
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="dividas">
          <DebtsTab
            month={month}
            bills={bills.data ?? []}
            onNew={() => {
              setDebtForm('new');
            }}
            onEdit={setDebtForm}
            onRemove={setRemovingDebt}
            onPay={(debt) => {
              setPaying({
                title: `Pagar parcela de ${debt.name}`,
                description: 'Paga a próxima parcela em aberto (a mais antiga).',
                amount: debt.installmentAmount,
                accountLabel: 'Paguei com a conta',
                confirmLabel: 'Pagar parcela',
                doneLabel: 'Parcela paga!',
                onConfirm: (accountId) => payInstallment.mutateAsync({ debtId: debt.id, accountId }),
              });
            }}
          />
        </TabsContent>
      </Tabs>

      <TransactionFormDialog open={formOpen} onOpenChange={setFormOpen} kind="fixed" transaction={editing} />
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
      <DebtFormDialog
        debt={debtForm}
        onOpenChange={(open) => {
          if (!open) setDebtForm(null);
        }}
      />
      <RemoveDebtDialog
        debt={removingDebt}
        onOpenChange={(open) => {
          if (!open) setRemovingDebt(null);
        }}
      />
    </div>
  );
}

type RowActions = Pick<Parameters<typeof TransactionRow>[0], 'onEdit' | 'onRemove' | 'onMarkPaid' | 'onMarkPending'>;

function BillsSummary({ bills: all }: { bills: Transaction[] }) {
  // Assinaturas no crédito são pagas pela fatura do cartão: ficam fora do "pago/falta pagar" daqui.
  const bills = all.filter((tx) => tx.paymentMethod !== 'credit');
  const sum = (list: Transaction[]) => list.reduce((s, tx) => s + tx.amount, 0);
  const paid = bills.filter((tx) => tx.status === 'paid');
  const overdue = bills.filter((tx) => tx.status === 'overdue');
  const items = [
    { label: 'Total do mês (fora do cartão)', value: formatBRL(sum(bills)), className: '' },
    { label: 'Já pago', value: formatBRL(sum(paid)), className: 'text-success-text' },
    { label: 'Falta pagar', value: formatBRL(sum(bills) - sum(paid)), className: '' },
    {
      label: 'Atrasadas',
      value: overdue.length === 0 ? 'Nenhuma' : `${overdue.length} · ${formatBRL(sum(overdue))}`,
      className: overdue.length > 0 ? 'text-danger-text' : '',
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label} className="px-4 py-3">
          <dt className="text-muted text-xs">{item.label}</dt>
          <dd className={cn('font-display tabular mt-1 text-lg font-semibold', item.className)}>{item.value}</dd>
        </Card>
      ))}
    </dl>
  );
}

function BillsList({ bills, rowActions }: { bills: Transaction[]; rowActions: RowActions }) {
  const lookups = useLookups();
  const sorted = [...bills].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div>
      <TransactionListHeader />
      <Card>
        <ul className="divide-border divide-y">
          {sorted.map((tx) => (
            <TransactionRow key={tx.id} tx={tx} lookups={lookups} showDate {...rowActions} />
          ))}
        </ul>
      </Card>
    </div>
  );
}

function BillsCalendar({
  month,
  bills,
  onPick,
  rowActions,
}: {
  month: YearMonth;
  bills: Transaction[];
  onPick: (tx: Transaction) => void;
  rowActions: RowActions;
}) {
  const lookups = useLookups();
  const today = todayISO();
  const byDate = new Map<string, Transaction[]>();
  for (const tx of bills) byDate.set(tx.date, [...(byDate.get(tx.date) ?? []), tx]);
  const ascending = groupByDay([...bills].sort((a, b) => a.date.localeCompare(b.date)));

  return (
    <>
      {/* Desktop: grade do mês com os vencimentos de cada dia */}
      <Card className="hidden overflow-hidden lg:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">Vencimentos de {monthLabel(month)}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th
                  key={d}
                  scope="col"
                  className="text-muted border-border border-b py-2 text-xs font-medium capitalize"
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(month).map((week, w) => (
              <tr key={w}>
                {week.map((date, d) => (
                  <td
                    key={date ?? `vazio-${w}-${d}`}
                    className="border-border h-24 border-t border-r align-top last:border-r-0"
                  >
                    {date ? (
                      <div className="flex h-full flex-col gap-1 p-1.5">
                        <span
                          className={cn(
                            'tabular grid size-6 place-items-center rounded-full text-xs',
                            date === today ? 'bg-brand-500 text-on-brand font-semibold' : 'text-muted',
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        {(byDate.get(date) ?? []).map((tx) => {
                          const status = statusMeta(tx);
                          return (
                            <button
                              key={tx.id}
                              type="button"
                              onClick={() => {
                                onPick(tx);
                              }}
                              aria-label={`${canMarkPaid(tx) ? 'Pagar' : 'Editar'} ${tx.description}, ${formatBRL(tx.amount)}, ${status.label}`}
                              className="hover:bg-primary/8 rounded-input flex w-full items-center gap-1.5 px-1 py-0.5 text-left text-xs"
                            >
                              <span aria-hidden className={cn('size-2 shrink-0 rounded-full', DOT_TONE[status.tone])} />
                              <span className="truncate">{tx.description}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Celular e tablet: lista por dia (na grade de 768 px os nomes cortam) */}
      <div className="flex flex-col gap-4 lg:hidden">
        {ascending.map((group) => (
          <section key={group.date} aria-label={formatDate(group.date, "d 'de' MMMM")}>
            <h3
              className={cn(
                'px-1 pb-2 text-sm font-semibold first-letter:uppercase',
                group.date === today && 'text-brand-text',
              )}
            >
              {formatDate(group.date, "EEEE, d 'de' MMMM")}
              {group.date === today ? ' · hoje' : ''}
            </h3>
            <Card>
              <ul className="divide-border divide-y">
                {group.transactions.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} lookups={lookups} {...rowActions} />
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>
    </>
  );
}

function DebtsTab({
  month,
  bills,
  onNew,
  onEdit,
  onRemove,
  onPay,
}: {
  month: YearMonth;
  bills: Transaction[];
  onNew: () => void;
  onEdit: (debt: Debt) => void;
  onRemove: (debt: Debt) => void;
  onPay: (debt: Debt) => void;
}) {
  const debts = useDebts();
  if (debts.isPending) return <Skeleton className="rounded-card h-48" />;
  if (debts.isError) return <LoadError what="suas dívidas" onRetry={() => void debts.refetch()} />;
  if (debts.data.length === 0) {
    return (
      <EmptyState
        illustration={<img src={FOX_POSES.happy} alt="" className="w-40" />}
        title="Nenhuma dívida cadastrada"
        description="Se tiver financiamento, empréstimo ou parcelamento, cadastre aqui para ver quanto falta e o saldo devedor."
        action={
          <Button icon={<Plus />} onClick={onNew}>
            Cadastrar dívida
          </Button>
        }
      />
    );
  }
  const totalRemaining = debts.data.reduce((sum, d) => sum + debtRemaining(d), 0);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">
        Saldo devedor somado: <span className="text-primary tabular font-semibold">{formatBRL(totalRemaining)}</span>
      </p>
      <Stagger className="grid gap-4 lg:grid-cols-2">
        {debts.data.map((debt) => (
          <StaggerItem key={debt.id}>
            <DebtCard
              debt={debt}
              thisMonth={bills.find((tx) => tx.debtId === debt.id)}
              month={month}
              onEdit={onEdit}
              onRemove={onRemove}
              onPay={onPay}
            />
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  );
}

function DebtCard({
  debt,
  thisMonth,
  month,
  onEdit,
  onRemove,
  onPay,
}: {
  debt: Debt;
  thisMonth: Transaction | undefined;
  month: YearMonth;
  onEdit: (debt: Debt) => void;
  onRemove: (debt: Debt) => void;
  onPay: (debt: Debt) => void;
}) {
  const recurring = debt.type === 'recurring';
  const left = Math.max(0, debt.installmentsTotal - debt.installmentsPaid);
  const done = !recurring && left === 0;
  const status = thisMonth ? statusMeta(thisMonth) : null;
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display truncate text-lg font-semibold">{debt.name}</h3>
            <p className="text-muted text-sm">
              {DEBT_TYPE_LABEL[debt.type]} · vence dia {debt.dueDay}
              {debt.interestRate !== undefined ? ` · ${String(debt.interestRate).replace('.', ',')}% a.m.` : ''}
            </p>
          </div>
          {done ? (
            <Badge tone="success">Quitada</Badge>
          ) : status ? (
            <Badge tone={status.tone} title={`Parcela de ${monthLabel(month)}`}>
              {status.label}
            </Badge>
          ) : null}
        </div>

        <p className="text-sm">
          Parcela <span className="tabular font-semibold">{formatBRL(debt.installmentAmount)}</span>
        </p>

        {recurring ? (
          <p className="text-muted text-sm">Sem número de parcelas: segue todo mês até você encerrar.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <ProgressBar
              value={debt.installmentsPaid}
              max={debt.installmentsTotal}
              tone={done ? 'success' : 'brand'}
              label={`Parcelas pagas de ${debt.name}`}
              valueText={`${debt.installmentsPaid} de ${debt.installmentsTotal} parcelas pagas`}
            />
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span>{done ? 'Todas as parcelas pagas' : `Faltam ${left} de ${debt.installmentsTotal} parcelas`}</span>
              <span className="text-muted">
                Saldo devedor{' '}
                <span className="text-primary tabular font-semibold">{formatBRL(debtRemaining(debt))}</span>
              </span>
            </div>
          </div>
        )}

        <div className="mt-auto flex flex-wrap gap-2">
          {done ? null : (
            <Button
              size="sm"
              icon={<Wallet />}
              onClick={() => {
                onPay(debt);
              }}
            >
              Pagar parcela
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<Pencil />}
            onClick={() => {
              onEdit(debt);
            }}
          >
            Editar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 />}
            onClick={() => {
              onRemove(debt);
            }}
          >
            Excluir
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** "2 parcelas vencidas (R$ 600,00) serão excluídas." */
const removalLine = (count: number, kind: 'vencida' | 'futura', amount: number) =>
  count === 1
    ? `1 parcela ${kind} (${formatBRL(amount)}) será excluída.`
    : `${count} parcelas ${kind}s (${formatBRL(amount)}) serão excluídas.`;

function RemoveDebtDialog({ debt, onOpenChange }: { debt: Debt | null; onOpenChange: (open: boolean) => void }) {
  const remove = useRemoveDebt();
  const installments = useDebtInstallments(debt?.id);
  const summary = installments.data ? debtRemovalSummary(installments.data, todayISO()) : null;
  const [error, setError] = useState<string | null>(null);
  async function confirm() {
    if (!debt) return;
    setError(null);
    try {
      await remove.mutateAsync(debt.id);
      toast({ tone: 'success', title: 'Dívida excluída', description: debt.name });
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : 'Não deu para excluir agora. Tente de novo.');
    }
  }
  return (
    <Dialog
      open={debt !== null}
      onOpenChange={(open) => {
        setError(null);
        onOpenChange(open);
      }}
    >
      <ResponsiveDialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Excluir {debt?.name}?</DialogTitle>
          <DialogDescription>
            Somem todas as parcelas que ainda não foram pagas; as já pagas continuam no histórico como contas fixas.
          </DialogDescription>
        </DialogHeader>
        {installments.isPending && debt ? (
          <Skeleton className="mt-3 h-10" />
        ) : summary ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {summary.overdue.count > 0 ? (
              <li className="text-danger-text">
                {removalLine(summary.overdue.count, 'vencida', summary.overdue.amount)}
              </li>
            ) : null}
            <li>
              {summary.upcoming.count > 0
                ? removalLine(summary.upcoming.count, 'futura', summary.upcoming.amount)
                : 'Nenhuma parcela futura.'}
            </li>
          </ul>
        ) : null}
        {error ? (
          <p role="alert" className="text-danger-text bg-danger/12 rounded-input mt-3 px-3 py-2 text-sm">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button variant="danger" loading={remove.isPending} onClick={() => void confirm()}>
            Excluir
          </Button>
        </DialogFooter>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
