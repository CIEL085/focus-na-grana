import { ListFilter, Plus, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useDeferredValue, useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  FormField,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Skeleton,
  springs,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { groupByDay } from '@/features/cards/card-view';
import { PayDialog, type PayRequest } from '@/features/transactions/PayDialog';
import { RemoveTransactionDialog } from '@/features/transactions/RemoveTransactionDialog';
import { TransactionFormDialog } from '@/features/transactions/TransactionFormDialog';
import { useLookups } from '@/features/transactions/lookups';
import { TransactionListHeader, TransactionRow } from '@/features/transactions/TransactionRow';
import { formatDate, monthLabel } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { useMarkPaid, useMarkPending, useTransactions } from '@/services/queries';
import { usePeriod } from '@/stores/period';
import type { Transaction } from '@/types/entities';

import { activeChips, EMPTY_FILTERS, toServiceFilters, type VariableFilterState } from './variable-filters';

/** /variaveis (§4.4): gastos do dia a dia com filtros combináveis, agrupados por dia. */
export function VariablePage() {
  const month = usePeriod((s) => s.month);
  const lookups = useLookups();
  const [filters, setFilters] = useState<VariableFilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | undefined>(undefined);
  const [removing, setRemoving] = useState<Transaction | null>(null);
  const [paying, setPaying] = useState<PayRequest | null>(null);
  const markPaid = useMarkPaid();
  const markPending = useMarkPending();

  // O texto filtra enquanto digita, sem travar o campo.
  const deferred = useDeferredValue(filters);
  const list = useTransactions(toServiceFilters(deferred, month));

  const chips = activeChips(filters, {
    category: (id) => lookups.categories.get(id)?.name ?? 'Categoria',
    tag: (id) => lookups.tags.get(id)?.name ?? 'tag',
    source: (value) => {
      const [kind, id = ''] = value.split(':');
      if (kind === 'card') return `Cartão ${lookups.cards.get(id)?.nickname ?? ''}`.trim();
      return lookups.accounts.get(id)?.name ?? 'Conta';
    },
  });
  const set = (patch: Partial<VariableFilterState>) => {
    setFilters((f) => ({ ...f, ...patch }));
  };

  const items = list.data ?? [];
  const groups = groupByDay(items);
  const total = items.reduce((sum, tx) => sum + tx.amount, 0);
  const periodText =
    filters.period === 'month' ? monthLabel(month) : (chips.find((c) => c.key === 'period')?.label ?? 'todo o período');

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
        title: `Pagar ${tx.description}`,
        description: `Lançado para ${formatDate(tx.date)}.`,
        amount: tx.amount,
        accountId: tx.accountId,
        accountLabel: 'Paguei com a conta',
        confirmLabel: 'Marcar como pago',
        doneLabel: 'Pago!',
        onConfirm: (accountId) => markPaid.mutateAsync({ id: tx.id, input: { accountId } }),
      });
    },
    onMarkPending: (tx: Transaction) => {
      void markPending.mutateAsync(tx.id);
    },
  };

  let body;
  if (list.isPending) {
    body = <ListSkeleton />;
  } else if (list.isError) {
    body = <LoadError what="seus gastos" onRetry={() => void list.refetch()} />;
  } else if (items.length === 0) {
    body =
      chips.length > 0 ? (
        <EmptyState
          illustration={<img src={FOX_POSES.searching} alt="" className="w-36" />}
          title="Nada por aqui com esses filtros"
          description="Tente tirar algum filtro ou ampliar a faixa de valor."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
              }}
            >
              Limpar filtros
            </Button>
          }
        />
      ) : (
        <EmptyState
          illustration={<img src={FOX_POSES.sleeping} alt="" className="w-40" />}
          title={`Nenhum gasto em ${monthLabel(month)}`}
          description="Lance o primeiro e eu já começo a organizar por dia e categoria. Dica: o botão + (ou a tecla N no computador) abre o lançamento rápido."
          action={
            <Button icon={<Plus />} onClick={openCreate}>
              Lançar um gasto
            </Button>
          }
        />
      );
  } else {
    body = (
      <div className="flex flex-col gap-5">
        <TransactionListHeader />
        {groups.map((group) => (
          <section key={group.date} aria-label={formatDate(group.date, "EEEE, d 'de' MMMM")}>
            <header className="flex items-baseline justify-between gap-3 px-1 pb-2">
              <h2 className="text-sm font-semibold first-letter:uppercase">
                {formatDate(group.date, "EEEE, d 'de' MMMM")}
              </h2>
              <p className="text-muted text-xs">
                Subtotal <span className="text-primary tabular font-semibold">{formatBRL(group.total)}</span>
              </p>
            </header>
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
    );
  }

  const sources = {
    cards: [...lookups.cards.values()],
    accounts: [...lookups.accounts.values()].filter((a) => !a.archived),
  };
  const tagList = [...lookups.tags.values()].sort((a, b) => a.name.localeCompare(b.name));
  const categoryList = [...lookups.categories.values()].filter((c) => c.kind === 'expense' && !c.archived);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Gastos variáveis"
        description="O dia a dia: mercado, delivery, transporte e tudo que muda de mês para mês."
        actions={
          <Button icon={<Plus />} onClick={openCreate}>
            Novo gasto
          </Button>
        }
      />

      <Card className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-60 flex-1">
            <label htmlFor="busca-gastos" className="sr-only">
              Buscar por descrição ou tag
            </label>
            <Input
              id="busca-gastos"
              type="search"
              leading={<Search />}
              placeholder="Buscar por descrição ou tag"
              value={filters.text}
              onChange={(event) => {
                set({ text: event.target.value });
              }}
            />
          </div>
          <Button
            variant="secondary"
            icon={<ListFilter />}
            aria-expanded={showFilters}
            aria-controls="painel-filtros"
            onClick={() => {
              setShowFilters((v) => !v);
            }}
          >
            Filtros{chips.length > 0 ? ` (${chips.length})` : ''}
          </Button>
        </div>

        {showFilters ? (
          <div id="painel-filtros" className="border-border grid gap-5 border-t pt-4 lg:grid-cols-2">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Período</legend>
              <SegmentedControl
                label="Período"
                size="sm"
                options={[
                  { value: 'month', label: monthLabel(month) },
                  { value: 'custom', label: 'Personalizado' },
                ]}
                value={filters.period}
                onValueChange={(period) => {
                  set({ period });
                }}
              />
              {filters.period === 'custom' ? (
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="De">
                    <Input
                      type="date"
                      value={filters.from}
                      max={filters.to || undefined}
                      onChange={(event) => {
                        set({ from: event.target.value });
                      }}
                    />
                  </FormField>
                  <FormField label="Até">
                    <Input
                      type="date"
                      value={filters.to}
                      min={filters.from || undefined}
                      onChange={(event) => {
                        set({ to: event.target.value });
                      }}
                    />
                  </FormField>
                </div>
              ) : null}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Cartão ou conta" className="sm:col-span-2">
                <Select
                  value={filters.source || 'todos'}
                  onValueChange={(value) => {
                    set({ source: value === 'todos' ? '' : value });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    {sources.cards.length > 0 ? (
                      <SelectGroup>
                        <SelectLabel>Cartões</SelectLabel>
                        {sources.cards.map((c) => (
                          <SelectItem key={c.id} value={`card:${c.id}`}>
                            {c.nickname} · final {c.last4}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ) : null}
                    <SelectGroup>
                      <SelectLabel>Contas</SelectLabel>
                      {sources.accounts.map((a) => (
                        <SelectItem key={a.id} value={`account:${a.id}`}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Valor mínimo">
                <Input
                  inputMode="decimal"
                  leading="R$"
                  placeholder="0,00"
                  value={filters.min}
                  onChange={(event) => {
                    set({ min: event.target.value });
                  }}
                />
              </FormField>
              <FormField label="Valor máximo">
                <Input
                  inputMode="decimal"
                  leading="R$"
                  placeholder="sem limite"
                  value={filters.max}
                  onChange={(event) => {
                    set({ max: event.target.value });
                  }}
                />
              </FormField>
            </div>

            <ChipGroup
              legend="Categorias"
              items={categoryList.map((c) => ({ id: c.id, label: c.name, color: c.color }))}
              selected={filters.categoryIds}
              onChange={(categoryIds) => {
                set({ categoryIds });
              }}
            />
            <ChipGroup
              legend="Tags"
              items={tagList.map((t) => ({ id: t.id, label: `#${t.name}`, color: t.color }))}
              selected={filters.tagIds}
              onChange={(tagIds) => {
                set({ tagIds });
              }}
            />
          </div>
        ) : null}

        {chips.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2" aria-label="Filtros ativos">
            <AnimatePresence initial={false} mode="popLayout">
              {chips.map((chip) => (
                <motion.div
                  key={chip.key}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={springs.snappy}
                >
                  <Chip
                    size="sm"
                    removeLabel={`Tirar o filtro ${chip.label}`}
                    onRemove={() => {
                      setFilters(chip.without);
                    }}
                  >
                    {chip.label}
                  </Chip>
                </motion.div>
              ))}
            </AnimatePresence>
            <motion.div layout transition={springs.snappy}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFilters(EMPTY_FILTERS);
                }}
              >
                Limpar tudo
              </Button>
            </motion.div>
          </div>
        ) : null}
      </Card>

      {list.data && items.length > 0 ? (
        <p className="text-muted text-sm" aria-live="polite">
          {items.length} {items.length === 1 ? 'gasto' : 'gastos'} em {periodText} ·{' '}
          <span className="text-primary tabular font-semibold">{formatBRL(total)}</span>
        </p>
      ) : null}

      {body}

      <TransactionFormDialog open={formOpen} onOpenChange={setFormOpen} kind="variable" transaction={editing} />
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

function ChipGroup({
  legend,
  items,
  selected,
  onChange,
}: {
  legend: string;
  items: { id: string; label: string; color: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Chip
            key={item.id}
            size="sm"
            dotColor={item.color}
            selected={selected.includes(item.id)}
            onSelectedChange={(on) => {
              onChange(on ? [...selected, item.id] : selected.filter((id) => id !== item.id));
            }}
          >
            {item.label}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-3">
      <span className="sr-only">Carregando seus gastos…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="rounded-card h-32" />
        </div>
      ))}
    </div>
  );
}
