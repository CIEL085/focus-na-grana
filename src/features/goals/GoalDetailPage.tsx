import { ArrowLeft, Check, Flag, Pencil, PiggyBank } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  CountUp,
  EmptyState,
  PageHeader,
  ProgressRing,
  Skeleton,
  Stagger,
  StaggerItem,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { Loadable, SectionCard } from '@/features/dashboard/bits';
import { addMonthsToMonth, formatDate, monthLabel, monthOf, parseIsoDate, todayISO, toIsoDate } from '@/lib/dates';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import { useDebts, useGoalContributions, useGoalsProgress } from '@/services/queries';
import type { GoalProgress } from '@/services/types';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { GoalContribution } from '@/types/entities';

import { ContributionDialog } from './ContributionDialog';
import { GoalActionsMenu, GoalStatusBadge } from './goal-bits';
import { GoalCover } from './GoalCover';
import { GoalFormDialog } from './GoalFormDialog';
import {
  contributionSeries,
  currentMonthlyPace,
  estimateCompletion,
  estimateText,
  FUNDING_LABEL,
  GOAL_KIND_LABEL,
  monthTotals,
  nextMilestone,
  paceCountsThisMonth,
  type SeriesPoint,
} from './goals-view';

const backLink = (
  <Link
    to="/metas"
    className="text-muted hover:text-primary focus-visible:ring-brand-500 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm outline-none focus-visible:ring-2"
  >
    <ArrowLeft aria-hidden className="size-4" /> Metas
  </Link>
);

/** /metas/:id: progresso, marcos, previsão no ritmo atual, histórico de aportes e o "guardei dinheiro". */
export function GoalDetailPage() {
  const { id } = useParams();
  // A lista já vem em cache da /metas; meta ausente vira "não encontrada" na hora (sem esperar retentativas)
  const goals = useGoalsProgress({ includeArchived: true });
  const entry = goals.data?.find((p) => p.goal.id === id);

  if (goals.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-6">
        <span className="sr-only">Carregando a meta…</span>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="rounded-card h-72" />
        <Skeleton className="rounded-card h-64" />
      </div>
    );
  }
  if (goals.isError) return <LoadError what="esta meta" onRetry={() => void goals.refetch()} />;
  if (!entry) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <EmptyState
          illustration={<img src={FOX_POSES.searching} alt="" className="w-36" />}
          title="Não encontramos essa meta"
          description="Procurei por toda parte! Ela pode ter sido removida ou o link está diferente. Suas outras metas continuam lá."
          action={
            <Button asChild>
              <Link to="/metas">Ver minhas metas</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <GoalDetail progress={entry} />;
}

function GoalDetail({ progress: p }: { progress: GoalProgress }) {
  const { goal } = p;
  const [editing, setEditing] = useState(false);
  const [contributing, setContributing] = useState(false);
  const takesContributions = goal.fundingMode === 'manual' || goal.fundingMode === 'monthly';
  const canContribute = takesContributions && goal.status === 'active';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={backLink}
        title={goal.name}
        description={goal.description || `${GOAL_KIND_LABEL[goal.kind]} · ${FUNDING_LABEL[goal.fundingMode]}`}
        actions={
          <>
            {canContribute ? (
              <Button
                icon={<PiggyBank />}
                onClick={() => {
                  setContributing(true);
                }}
              >
                Guardei dinheiro
              </Button>
            ) : null}
            <Button
              variant="secondary"
              icon={<Pencil />}
              onClick={() => {
                setEditing(true);
              }}
            >
              Editar
            </Button>
            <GoalActionsMenu
              goal={goal}
              onEdit={() => {
                setEditing(true);
              }}
            />
          </>
        }
      />

      <Overview progress={p} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Milestones progress={p} />
        <Forecast progress={p} />
      </div>

      {takesContributions ? (
        <History progress={p} />
      ) : (
        <SectionCard title="Histórico">
          <p className="text-muted text-sm leading-relaxed">
            {goal.fundingMode === 'linkedDebt'
              ? 'Esta meta anda sozinha: cada parcela paga da dívida vinculada conta como progresso. Pague as parcelas em Fixas e dívidas.'
              : 'Esta meta anda sozinha: o valor atual dos investimentos vinculados conta como progresso. Atualize os valores em Investimentos.'}
          </p>
        </SectionCard>
      )}

      {goal.status === 'paused' && takesContributions ? (
        <p className="text-muted text-sm">Esta meta está pausada. Retome pelo menu de ações para registrar aportes.</p>
      ) : null}

      <GoalFormDialog
        goal={editing ? goal : null}
        onOpenChange={(open) => {
          if (!open) setEditing(false);
        }}
      />
      <ContributionDialog goal={goal} open={contributing} onOpenChange={setContributing} />
    </div>
  );
}

// -------------------------------------------------------------------- visão geral

function Overview({ progress: p }: { progress: GoalProgress }) {
  const { goal } = p;
  // floor: 99,5% não pode aparecer como 100% numa meta que ainda não fechou.
  const pct = Math.floor(p.progress * 100);
  const remaining = Math.max(0, p.target - p.current);
  const muted = goal.status === 'paused' || goal.status === 'archived';
  return (
    <Card className="overflow-hidden">
      <GoalCover goal={goal} className="h-28 sm:h-40" />
      <CardContent className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <ProgressRing
          value={pct}
          size={148}
          thickness={12}
          tone={muted ? 'info' : p.pace === 'done' ? 'success' : 'brand'}
          label={`Progresso da meta ${goal.name}`}
          valueText={`${pct}%, ${formatBRL(p.current)} de ${formatBRL(p.target)}`}
        >
          <span className="flex flex-col items-center leading-tight">
            <CountUp
              value={pct}
              format={(v) => `${Math.floor(v)}%`}
              className="font-display tabular text-3xl font-semibold"
            />
            <span className="text-muted text-xs">da meta</span>
          </span>
        </ProgressRing>
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <GoalStatusBadge progress={p} />
            <Badge>{GOAL_KIND_LABEL[goal.kind]}</Badge>
            <Badge>{FUNDING_LABEL[goal.fundingMode]}</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm lg:grid-cols-4">
            <div>
              <dt className="text-muted text-xs">Guardado</dt>
              <dd className="font-display tabular text-xl font-semibold">{formatBRL(p.current)}</dd>
            </div>
            <div>
              <dt className="text-muted text-xs">Alvo</dt>
              <dd className="font-display tabular text-xl font-semibold">{formatBRL(p.target)}</dd>
            </div>
            <div>
              <dt className="text-muted text-xs">Faltam</dt>
              <dd className="tabular font-medium">{formatBRL(remaining)}</dd>
            </div>
            <div>
              <dt className="text-muted text-xs">Prazo</dt>
              <dd className="tabular font-medium">{formatDate(goal.deadline)}</dd>
            </div>
          </dl>
          {p.pace !== 'done' && goal.status === 'active' && goal.deadline < todayISO() ? (
            <p className="text-sm">
              O prazo passou em {formatDate(goal.deadline)}: faltam{' '}
              <span className="tabular font-semibold">{formatBRL(remaining)}</span>. Que tal escolher um novo prazo?
            </p>
          ) : p.pace !== 'done' && goal.status === 'active' && p.monthlyNeeded > 0 ? (
            <p className="text-sm">
              {goal.fundingMode === 'linkedDebt' ? 'Para quitar no prazo, pague' : 'Para chegar no prazo, guarde'}{' '}
              <span className="tabular font-semibold">{formatBRL(p.monthlyNeeded)}</span> por mês
              {goal.fundingMode === 'linkedDebt' ? ' (a parcela)' : ''}.
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------------- marcos

function Milestones({ progress: p }: { progress: GoalProgress }) {
  const next = nextMilestone(p.goal.milestones, p.current, p.target);
  const reached = new Set(p.milestonesReached);
  return (
    <SectionCard
      title="Marcos"
      description={
        next
          ? `Próximo: ${next.percent}% (${formatBRL(next.amount)}). Faltam ${formatBRL(next.missing)}.`
          : 'Todos os marcos foram alcançados!'
      }
    >
      <ul className="flex flex-wrap gap-2">
        {p.goal.milestones.map((m) => {
          const done = reached.has(m);
          return (
            <li
              key={m}
              className={cn(
                'rounded-chip inline-flex items-center gap-1.5 border px-3 py-1 text-sm font-medium',
                done ? 'border-success/40 bg-success/12 text-success-text' : 'border-border text-muted',
              )}
            >
              {done ? <Check aria-hidden className="size-3.5" /> : <Flag aria-hidden className="size-3.5" />}
              <span className="tabular">{m}%</span>
              <span className="sr-only">{done ? 'alcançado' : 'a alcançar'}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

// ----------------------------------------------------------------------- previsão

function Forecast({ progress: p }: { progress: GoalProgress }) {
  const { goal } = p;
  const debts = useDebts();
  const today = todayISO();
  const debt = debts.data?.find((d) => d.id === goal.linkedDebtId);
  // Pausada ou arquivada não tem ritmo: a previsão some em vez de prometer um mês.
  const stopped = goal.status === 'paused' || goal.status === 'archived';
  const pace = stopped ? null : currentMonthlyPace(goal, p.current, today, debt);
  // Aporte (mensal) ou parcela (dívida) que ainda cai neste mês conta no próprio mês, como na Projeção.
  const fromMonth = paceCountsThisMonth(goal, p.lastContributionDate, today, debt)
    ? addMonthsToMonth(monthOf(today), -1)
    : monthOf(today);
  const estimate = estimateCompletion(p.current, p.target, pace, goal.deadline, today, fromMonth);
  const pose =
    estimate.kind === 'done' ? 'celebrate' : estimate.kind === 'month' && estimate.onTime ? 'happy' : 'thinking';
  return (
    <SectionCard title="Quando você chega lá" description="Projeção no ritmo atual, sem contar imprevistos.">
      <div className="flex items-center gap-4">
        <img src={FOX_POSES[pose]} alt="" className="w-20 shrink-0" />
        <div className="flex flex-col gap-1">
          {estimate.kind === 'month' ? (
            <p className="font-display text-lg font-semibold first-letter:uppercase">{monthLabel(estimate.month)}</p>
          ) : null}
          <p className="text-sm leading-relaxed text-pretty">
            {stopped
              ? goal.status === 'archived'
                ? 'Meta arquivada: reative para ver a projeção.'
                : 'Meta pausada: a projeção volta quando você retomar.'
              : estimateText(estimate, goal.fundingMode)}
          </p>
          {pace !== null && estimate.kind === 'month' ? (
            <p className="text-muted text-xs">
              Ritmo considerado: <span className="tabular">{formatBRL(pace)}</span> por mês
              {goal.fundingMode === 'manual' ? ' (média desde a criação)' : ''}.
            </p>
          ) : null}
        </div>
      </div>
    </SectionCard>
  );
}

// ----------------------------------------------------------------------- histórico

function History({ progress: p }: { progress: GoalProgress }) {
  const { goal } = p;
  const contributions = useGoalContributions(goal.id);
  const month = usePeriod((s) => s.month);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <SectionCard title="Histórico de aportes" description="Quanto já estava guardado ao longo do tempo.">
        <Loadable query={contributions} what="os aportes" skeleton={<Skeleton className="h-56" />}>
          {(list) => (
            <HistoryChart points={contributionSeries(goal, list, todayISO())} target={p.target} color={goal.color} />
          )}
        </Loadable>
      </SectionCard>
      <SectionCard title="Aportes">
        <Loadable query={contributions} what="os aportes" skeleton={<Skeleton className="h-40" />}>
          {(list) => <ContributionList list={list} month={month} />}
        </Loadable>
      </SectionCard>
    </div>
  );
}

function ContributionList({ list, month }: { list: GoalContribution[]; month: string }) {
  const inMonth = monthTotals(list, month);
  if (list.length === 0) {
    return (
      <EmptyState
        className="py-4"
        illustration={<img src={FOX_POSES.counting} alt="" className="w-20" />}
        title="Nenhum aporte ainda"
        description="Quando guardar algo, registre em Guardei dinheiro e eu desenho a evolução aqui."
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted text-sm">
        Em {monthLabel(month)}:{' '}
        {inMonth.count === 0 ? (
          'nenhum aporte.'
        ) : (
          <>
            <span className="text-primary tabular font-medium">{formatBRL(inMonth.total)}</span> em {inMonth.count}{' '}
            {inMonth.count === 1 ? 'aporte' : 'aportes'}.
          </>
        )}
      </p>
      <Stagger className="flex max-h-80 flex-col overflow-y-auto">
        {list.map((c) => (
          <StaggerItem key={c.id} className="border-border flex items-center gap-3 border-b py-2.5 last:border-b-0">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{formatDate(c.date, "d 'de' MMM 'de' yyyy")}</p>
              {c.note ? <p className="text-muted truncate text-xs">{c.note}</p> : null}
            </div>
            <span className="tabular text-success-text text-sm font-semibold">+{formatBRL(c.amount)}</span>
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  );
}

function HistoryChart({ points, target, color }: { points: SeriesPoint[]; target: number; color: string }) {
  const reduced = useReducedMotionEffective();
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const data = points.map((pt) => ({ ...pt, t: parseIsoDate(pt.date).getTime() }));
  const top = Math.max(target, ...points.map((pt) => pt.total));
  return (
    <div aria-hidden className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: wide ? 8 : -8 }}>
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            tickFormatter={(t: number) => formatDate(toIsoDate(new Date(t)), 'MMM/yy')}
          />
          <YAxis
            hide={!wide}
            width={96}
            domain={[0, top]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            tickFormatter={(v: number) => formatBRLCompact(v)}
          />
          <Tooltip
            cursor={{ stroke: 'var(--border-control)' }}
            content={(props: TooltipContentProps) => <HistoryTooltip {...props} />}
          />
          <ReferenceLine
            y={target}
            stroke="var(--text-muted)"
            strokeDasharray="6 4"
            label={{ value: 'Alvo', position: 'insideTopRight', fill: 'var(--text-muted)', fontSize: 12 }}
          />
          <Area
            type="stepAfter"
            dataKey="total"
            stroke={color}
            strokeWidth={2}
            fill={color}
            fillOpacity={0.16}
            isAnimationActive={!reduced}
            animationDuration={400}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function HistoryTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as SeriesPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="text-muted">{formatDate(point.date, "d 'de' MMM 'de' yyyy")}</p>
      <p className="tabular">
        Guardado: <span className="font-medium">{formatBRL(point.total)}</span>
      </p>
    </div>
  );
}
