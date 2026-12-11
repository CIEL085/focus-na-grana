import { ArrowDown, ArrowUp, CalendarClock, GripVertical, Plus } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  Chip,
  cn,
  EmptyState,
  IconButton,
  PageHeader,
  ProgressBar,
  Skeleton,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { formatDate, todayISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { useGoalsProgress, useReorderGoals } from '@/services/queries';
import type { GoalProgress } from '@/services/types';
import type { Goal } from '@/types/entities';

import { GoalActionsMenu, GoalStatusBadge } from './goal-bits';
import { GoalCover } from './GoalCover';
import { GoalFormDialog } from './GoalFormDialog';
import { filterCounts, filterGoals, FILTERS, GOAL_KIND_LABEL, messageOf, moveId, type GoalFilter } from './goals-view';

/** /metas (§4.7.1): metas por prioridade, com progresso, ritmo, filtros, reordenação e ações. */
export function GoalsPage() {
  const goals = useGoalsProgress({ includeArchived: true });
  const [filter, setFilter] = useState<GoalFilter>('all');
  const [form, setForm] = useState<Goal | 'new' | null>(null);
  const openNew = () => {
    setForm('new');
  };

  let body;
  if (goals.isPending) {
    body = (
      <div aria-busy className="flex flex-col gap-4">
        <span className="sr-only">Carregando suas metas…</span>
        <Skeleton className="rounded-chip h-9 w-full max-w-xl" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="rounded-card h-40" />
        ))}
      </div>
    );
  } else if (goals.isError) {
    body = <LoadError what="suas metas" onRetry={() => void goals.refetch()} />;
  } else if (goals.data.length === 0) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.thinking} alt="" className="w-40" />}
        title="Nenhuma meta ainda"
        description="Uma viagem, uma reserva, aquela compra ou quitar uma dívida: dê um destino para o que sobra e eu ajudo a acompanhar o ritmo."
        action={
          <Button icon={<Plus />} onClick={openNew}>
            Criar primeira meta
          </Button>
        }
      />
    );
  } else {
    const counts = filterCounts(goals.data);
    const visible = filterGoals(goals.data, filter);
    // Número de prioridade igual em todos os filtros: a posição entre as não arquivadas.
    const rank = new Map(filterGoals(goals.data, 'all').map((p, i) => [p.goal.id, i + 1]));
    body = (
      <>
        <div role="group" aria-label="Filtrar metas por status" className="flex flex-wrap gap-2">
          {FILTERS.filter((f) => f.value === 'all' || counts[f.value] > 0).map((f) => (
            <Chip
              key={f.value}
              size="sm"
              selected={filter === f.value}
              onSelectedChange={() => {
                setFilter(f.value);
              }}
            >
              {`${f.label} (${counts[f.value]})`}
            </Chip>
          ))}
        </div>
        {visible.length === 0 ? (
          <EmptyState
            illustration={<img src={FOX_POSES.searching} alt="" className="w-32" />}
            title="Nenhuma meta com esse status"
            description="Escolha outro filtro para ver as demais."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setFilter('all');
                }}
              >
                Ver todas
              </Button>
            }
          />
        ) : (
          <GoalList
            items={visible}
            rank={rank}
            reorderable={filter === 'all'}
            onEdit={(goal) => {
              setForm(goal);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Metas"
        description="Seus objetivos em ordem de prioridade: quanto falta, quanto guardar por mês e se o ritmo está bom."
        actions={
          <Button icon={<Plus />} onClick={openNew}>
            Nova meta
          </Button>
        }
      />
      {body}
      <GoalFormDialog
        goal={form}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------------- lista

function GoalList({
  items,
  rank,
  reorderable,
  onEdit,
}: {
  items: GoalProgress[];
  rank: ReadonlyMap<string, number>;
  reorderable: boolean;
  onEdit: (goal: Goal) => void;
}) {
  const reorder = useReorderGoals();
  const serverIds = items.map((p) => p.goal.id);
  const serverKey = serverIds.join();
  const [synced, setSynced] = useState(serverKey);
  const [order, setOrder] = useState(serverIds);
  const orderRef = useRef(order);
  const [announcement, setAnnouncement] = useState('');
  // A lista do servidor mudou (filtro, nova meta, reordenação salva): a ordem local acompanha.
  if (serverKey !== synced) {
    setSynced(serverKey);
    setOrder(serverIds);
  }
  // O ref acompanha a ordem mostrada (inclusive a do servidor e o rollback de erro): o fim do arrasto envia ele.
  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  const byId = new Map(items.map((p) => [p.goal.id, p]));
  const ordered = order.flatMap((id) => byId.get(id) ?? []);

  const update = (next: string[]) => {
    orderRef.current = next;
    setOrder(next);
  };
  const commit = (next: string[]) => {
    if (next.join() === serverKey) return;
    reorder.mutate(next, {
      onError: (error) => {
        update(serverIds);
        toast({ tone: 'danger', title: 'Não deu para salvar a nova ordem', description: messageOf(error) });
      },
    });
  };
  const move = (id: string, delta: -1 | 1) => {
    const next = moveId(order, id, delta);
    update(next);
    commit(next);
    const name = byId.get(id)?.goal.name ?? 'A meta';
    setAnnouncement(`${name} agora é a prioridade ${next.indexOf(id) + 1} de ${next.length}.`);
    // O item muda de lugar no DOM: devolve o foco ao botão (ou ao outro, se este ficou desativado).
    requestAnimationFrame(() => {
      const same = document.querySelector<HTMLButtonElement>(`[data-move="${id}:${delta}"]:not(:disabled)`);
      const other = document.querySelector<HTMLButtonElement>(`[data-move="${id}:${-delta}"]:not(:disabled)`);
      (same ?? other)?.focus();
    });
  };

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {reorderable ? null : (
        <p className="text-muted text-sm">Para mudar a ordem de prioridade, volte para o filtro Todas.</p>
      )}
      <Reorder.Group
        as="ol"
        axis="y"
        values={order}
        onReorder={update}
        className="flex flex-col gap-4"
        aria-label="Metas por prioridade"
      >
        {ordered.map((p, index) => (
          <GoalRow
            key={p.goal.id}
            progress={p}
            position={index + 1}
            rank={rank.get(p.goal.id)}
            total={ordered.length}
            reorderable={reorderable}
            onMove={(delta) => {
              move(p.goal.id, delta);
            }}
            onDragEnd={() => {
              commit(orderRef.current);
            }}
            onEdit={() => {
              onEdit(p.goal);
            }}
          />
        ))}
      </Reorder.Group>
    </>
  );
}

function GoalRow({
  progress: p,
  position,
  rank,
  total,
  reorderable,
  onMove,
  onDragEnd,
  onEdit,
}: {
  progress: GoalProgress;
  position: number;
  rank: number | undefined;
  total: number;
  reorderable: boolean;
  onMove: (delta: -1 | 1) => void;
  onDragEnd: () => void;
  onEdit: () => void;
}) {
  const controls = useDragControls();
  const { goal } = p;
  // floor: 99,5% não pode aparecer como 100% numa meta que ainda não fechou.
  const pct = Math.floor(p.progress * 100);
  const remaining = Math.max(0, p.target - p.current);
  const active = goal.status === 'active' && p.pace !== 'done';
  const deadlinePassed = goal.deadline < todayISO();

  return (
    <Reorder.Item
      value={goal.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      className="list-none"
    >
      <Card className="flex flex-col overflow-hidden sm:flex-row">
        <GoalCover goal={goal} className="h-24 shrink-0 sm:h-auto sm:w-40 lg:w-48" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-display line-clamp-2 text-base font-semibold">
                <Link
                  to={`/metas/${goal.id}`}
                  className="hover:text-brand-text focus-visible:ring-brand-500 rounded-sm outline-none focus-visible:ring-2"
                >
                  {goal.name}
                </Link>
              </h2>
              <p className="text-muted flex flex-wrap items-center gap-x-2 text-xs">
                <span>{GOAL_KIND_LABEL[goal.kind]}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <CalendarClock aria-hidden className="size-3" /> Prazo {formatDate(goal.deadline)}
                </span>
              </p>
            </div>
            <GoalStatusBadge progress={p} />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="tabular">
                <span className="font-display text-lg font-semibold">{formatBRL(p.current)}</span>{' '}
                <span className="text-muted">de {formatBRL(p.target)}</span>
              </span>
              <span className="tabular text-muted font-medium">{pct}%</span>
            </div>
            <ProgressBar
              value={pct}
              label={`Progresso da meta ${goal.name}`}
              valueText={`${pct}%: ${formatBRL(p.current)} de ${formatBRL(p.target)}`}
              color={goal.status === 'paused' || goal.status === 'archived' ? 'var(--text-muted)' : goal.color}
            />
          </div>

          <p className="text-muted text-sm">
            {p.pace === 'done' ? (
              'Meta alcançada. Parabéns!'
            ) : (
              <>
                Faltam <span className="text-primary tabular font-medium">{formatBRL(remaining)}</span>
                {active && deadlinePassed ? ` · o prazo passou em ${formatDate(goal.deadline)}` : null}
                {active && !deadlinePassed && p.monthlyNeeded > 0 ? (
                  <>
                    {' '}
                    · {goal.fundingMode === 'linkedDebt' ? 'pague' : 'guarde'}{' '}
                    <span className="text-primary tabular font-medium">{formatBRL(p.monthlyNeeded)}</span> por mês
                    {goal.fundingMode === 'linkedDebt' ? ' (a parcela)' : ' para chegar no prazo'}
                  </>
                ) : null}
              </>
            )}
          </p>

          <div className="border-border mt-auto flex items-center gap-1 border-t pt-3">
            {reorderable ? (
              <>
                <span
                  aria-hidden
                  title="Arraste para mudar a prioridade"
                  className="text-muted hover:text-primary -ml-1 flex size-8 cursor-grab touch-none items-center justify-center rounded-full active:cursor-grabbing"
                  onPointerDown={(event) => {
                    controls.start(event);
                  }}
                >
                  <GripVertical className="size-4" />
                </span>
                <IconButton
                  size="sm"
                  label={`Subir a prioridade de ${goal.name}`}
                  data-move={`${goal.id}:-1`}
                  disabled={position === 1}
                  onClick={() => {
                    onMove(-1);
                  }}
                >
                  <ArrowUp />
                </IconButton>
                <IconButton
                  size="sm"
                  label={`Descer a prioridade de ${goal.name}`}
                  data-move={`${goal.id}:1`}
                  disabled={position === total}
                  onClick={() => {
                    onMove(1);
                  }}
                >
                  <ArrowDown />
                </IconButton>
              </>
            ) : null}
            <span className={cn('text-muted text-xs', reorderable && 'ml-1')}>
              {goal.status === 'archived' ? 'Arquivada' : `Prioridade ${reorderable ? position : (rank ?? position)}`}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button asChild size="sm" variant="ghost">
                <Link to={`/metas/${goal.id}`} aria-label={`Ver detalhes da meta ${goal.name}`}>
                  Detalhes
                </Link>
              </Button>
              <GoalActionsMenu goal={goal} onEdit={onEdit} />
            </div>
          </div>
        </div>
      </Card>
    </Reorder.Item>
  );
}
