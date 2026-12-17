import { CalendarClock, Droplets, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Area,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { reserveMonthsFrom } from '@/components/mascot/engine';
import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  CountUp,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  PageHeader,
  ProgressRing,
  Skeleton,
  Stagger,
  StaggerItem,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { Loadable, SectionCard } from '@/features/dashboard/bits';
import { formatDate, monthLabel, parseIsoDate, todayISO, toIsoDate } from '@/lib/dates';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import { useCashFlow, useInvestments } from '@/services/queries';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Investment } from '@/types/entities';

import { InvestmentFormDialog, RemoveInvestmentDialog } from './InvestmentDialogs';
import {
  allocationByType,
  evolutionSeries,
  formatPercent,
  INVESTMENT_TYPE_COLOR,
  INVESTMENT_TYPE_LABEL,
  LIQUIDITY_LABEL,
  portfolioTotals,
  RESERVE_TARGET_MONTHS,
  reserveMonthsLabel,
  reservePhrase,
  roundReserveMonths,
  returnOf,
  yieldLabel,
  type EvolutionPoint,
  type Totals,
  type TypeSlice,
} from './investments-view';

/** /investimentos (§4.7): carteira, distribuição por tipo, evolução, rentabilidade por ativo e reserva. */
export function InvestmentsPage() {
  const investments = useInvestments();
  const [form, setForm] = useState<Investment | 'new' | null>(null);
  const [removing, setRemoving] = useState<Investment | null>(null);
  const openNew = () => {
    setForm('new');
  };

  let body;
  if (investments.isPending) {
    body = (
      <div aria-busy className="flex flex-col gap-6">
        <span className="sr-only">Carregando seus investimentos…</span>
        <Skeleton className="rounded-card h-40" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="rounded-card h-72" />
          <Skeleton className="rounded-card h-72" />
        </div>
      </div>
    );
  } else if (investments.isError) {
    body = <LoadError what="seus investimentos" onRetry={() => void investments.refetch()} />;
  } else if (investments.data.length === 0) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.investing} alt="" className="w-40" />}
        title="Nenhum investimento por aqui ainda"
        description="Cadastre onde seu dinheiro está aplicado (até a poupança da reserva) e eu mostro a distribuição, o rendimento e quantos meses de despesas a reserva cobre."
        action={
          <Button icon={<Plus />} onClick={openNew}>
            Cadastrar primeiro investimento
          </Button>
        }
      />
    );
  } else {
    const list = investments.data;
    body = (
      <>
        <Summary totals={portfolioTotals(list)} />
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard title="Distribuição da carteira" description="Pelo valor atual, por tipo de investimento.">
            <AllocationDonut slices={allocationByType(list)} />
          </SectionCard>
          <ReserveCard investments={list} />
        </div>
        <SectionCard
          title="Evolução do patrimônio investido"
          description="Ainda não guardamos o histórico de cotações: o gráfico soma o valor aplicado na data de cada aplicação e mostra o valor atual só no ponto de hoje."
        >
          <EvolutionChart points={evolutionSeries(list, todayISO())} />
        </SectionCard>
        <section aria-labelledby="ativos" className="flex flex-col gap-4">
          <h2 id="ativos" className="font-display text-lg font-semibold">
            Rentabilidade por ativo
          </h2>
          <Stagger className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((i) => (
              <StaggerItem key={i.id}>
                <AssetCard
                  investment={i}
                  onEdit={() => {
                    setForm(i);
                  }}
                  onRemove={() => {
                    setRemoving(i);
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
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Investimentos"
        description="Onde seu dinheiro está trabalhando, quanto rendeu e se a reserva de emergência dá conta dos imprevistos. Conteúdo educativo, sem recomendação de ativos."
        actions={
          <Button icon={<Plus />} onClick={openNew}>
            Novo investimento
          </Button>
        }
      />
      {body}
      <InvestmentFormDialog
        investment={form}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
      />
      <RemoveInvestmentDialog
        investment={removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      />
    </div>
  );
}

function gainClass(gain: number) {
  return gain > 0 ? 'text-success-text' : gain < 0 ? 'text-danger-text' : 'text-muted';
}

function signedBRL(cents: number) {
  return `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${formatBRL(Math.abs(cents))}`;
}

function Summary({ totals }: { totals: Totals }) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="flex items-center gap-6">
        <div className="grid min-w-0 flex-1 gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-1">
            <p className="text-muted text-sm">Valor atual</p>
            <CountUp
              value={totals.current}
              format={formatBRL}
              className="font-display tabular text-3xl font-semibold"
            />
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-muted text-sm">Total aplicado</p>
            <p className="font-display tabular text-xl font-semibold">{formatBRL(totals.invested)}</p>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-muted text-sm">Rendimento</p>
            <p className={cn('font-display tabular text-xl font-semibold', gainClass(totals.gain))}>
              {signedBRL(totals.gain)} <span className="text-sm font-medium">({formatPercent(totals.gainRatio)})</span>
            </p>
          </div>
        </div>
        <img src={FOX_POSES.investing} alt="" className="hidden w-24 shrink-0 sm:block lg:w-28" />
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------- rosca

function AllocationDonut({ slices }: { slices: TypeSlice[] }) {
  const reduced = useReducedMotionEffective();
  const total = slices.reduce((s, c) => s + c.total, 0);
  if (slices.length === 0) {
    return <p className="text-muted text-sm">Os investimentos estão com valor atual zerado.</p>;
  }
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
      <div className="relative aspect-square w-full max-w-48 shrink-0">
        <div aria-hidden className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices.map((s) => ({ ...s, fill: s.color }))}
                dataKey="total"
                nameKey="label"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={slices.length > 1 ? 2 : 0}
                startAngle={90}
                endAngle={-270}
                stroke="var(--bg-surface)"
                isAnimationActive={!reduced}
                animationDuration={400}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-muted text-xs">Total</span>
          <span className="font-display tabular text-base font-semibold">{formatBRLCompact(total)}</span>
        </div>
      </div>
      <ul aria-label="Distribuição por tipo" className="flex w-full min-w-0 flex-col gap-2 text-sm sm:flex-1">
        {slices.map((s) => (
          <li key={s.type} className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
            <span className="min-w-0 flex-1 break-words">{s.label}</span>
            <span className="tabular text-muted">{Math.round(s.share * 100)}%</span>
            <span className="tabular text-right font-medium">{formatBRL(s.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------- reserva de emergência

function ReserveCard({ investments }: { investments: Investment[] }) {
  const month = usePeriod((s) => s.month);
  // Mesmos 6 meses do motor do Fox: a consulta sai do mesmo cache
  const flow = useCashFlow(month, 6);
  return (
    <SectionCard
      title="Reserva de emergência"
      description={`Meses de despesas cobertos, pela média dos 3 meses antes de ${monthLabel(month)}.`}
    >
      <Loadable query={flow} what="suas despesas" skeleton={<Skeleton className="h-32" />}>
        {(cashFlow) => {
          const months = reserveMonthsFrom(cashFlow, investments);
          const phrase = reservePhrase(months);
          const value = months === null ? 0 : roundReserveMonths(months);
          return (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
              <ProgressRing
                value={Math.min(value, RESERVE_TARGET_MONTHS)}
                max={RESERVE_TARGET_MONTHS}
                size={128}
                thickness={10}
                tone={phrase.tone}
                label="Reserva de emergência"
                valueText={
                  months === null
                    ? 'Sem despesas para medir'
                    : `${reserveMonthsLabel(value)} de despesas, de um alvo comum de ${RESERVE_TARGET_MONTHS}`
                }
              >
                <span className="flex flex-col items-center leading-tight">
                  <span className="font-display tabular text-2xl font-semibold">
                    {months === null ? '—' : reserveMonthsLabel(value).split(' ')[0]}
                  </span>
                  <span className="text-muted text-xs">de {RESERVE_TARGET_MONTHS} meses</span>
                </span>
              </ProgressRing>
              <p className="text-sm leading-relaxed text-pretty">{phrase.text}</p>
            </div>
          );
        }}
      </Loadable>
    </SectionCard>
  );
}

// ---------------------------------------------------------------------- evolução

function EvolutionChart({ points }: { points: EvolutionPoint[] }) {
  const reduced = useReducedMotionEffective();
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const last = points.at(-1);
  // Eixo de tempo de verdade: o espaço entre os pontos acompanha o tempo entre as aplicações
  const data = points.map((p) => ({ ...p, t: parseIsoDate(p.date).getTime() }));
  return (
    <div className="flex flex-col gap-3">
      <ul aria-hidden className="text-muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--info)' }} />
          Aplicado acumulado
        </li>
        <li className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed" style={{ borderColor: 'var(--success)' }} />
          Valor atual (hoje)
        </li>
      </ul>
      <div aria-hidden className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: wide ? 8 : -8 }}>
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
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              tickFormatter={(v: number) => formatBRLCompact(v)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--border-control)' }}
              content={(props: TooltipContentProps) => <EvolutionTooltip {...props} />}
            />
            <Area
              type="stepAfter"
              dataKey="invested"
              stroke="var(--info)"
              strokeWidth={2}
              fill="var(--info)"
              fillOpacity={0.12}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
            <Line
              type="linear"
              dataKey="current"
              stroke="var(--success)"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 3, fill: 'var(--success)' }}
              connectNulls={false}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {last ? (
        <p className="text-muted text-sm">
          Você aplicou <span className="text-primary tabular font-medium">{formatBRL(last.invested)}</span> ao longo do
          tempo e hoje isso vale{' '}
          <span className="text-primary tabular font-medium">{formatBRL(last.current ?? last.invested)}</span>.
        </p>
      ) : null}
    </div>
  );
}

function EvolutionTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as EvolutionPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="text-muted">{formatDate(point.date, "d 'de' MMM 'de' yyyy")}</p>
      <p className="tabular">
        Aplicado: <span className="font-medium">{formatBRL(point.invested)}</span>
      </p>
      {point.current !== undefined ? (
        <p className="tabular">
          Valor atual: <span className="font-medium">{formatBRL(point.current)}</span>
        </p>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------------ ativos

function AssetCard({
  investment: i,
  onEdit,
  onRemove,
}: {
  investment: Investment;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const r = returnOf(i.investedAmount, i.currentAmount);
  return (
    <Card className="relative h-full overflow-hidden">
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1"
        style={{ backgroundColor: INVESTMENT_TYPE_COLOR[i.type] }}
      />
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-medium">{i.name}</h3>
            <p className="text-muted truncate text-xs">
              {INVESTMENT_TYPE_LABEL[i.type]}
              {i.institution ? ` · ${i.institution}` : ''}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={`Ações de ${i.name}`} size="sm">
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil /> Editar
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onRemove}>
                <Trash2 /> Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
          <div>
            <dt className="text-muted text-xs">Aplicado</dt>
            <dd className="tabular">{formatBRL(i.investedAmount)}</dd>
          </div>
          <div>
            <dt className="text-muted text-xs">Atual</dt>
            <dd className="tabular font-medium">{formatBRL(i.currentAmount)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted text-xs">Rentabilidade</dt>
            <dd className={cn('tabular font-display text-lg font-semibold', gainClass(r.gain))}>
              {formatPercent(r.gainRatio)} <span className="text-sm font-medium">({signedBRL(r.gain)})</span>
            </dd>
          </div>
        </dl>
        <div className="mt-auto flex flex-wrap gap-2">
          <Badge>
            <Droplets aria-hidden className="size-3" /> Liquidez {LIQUIDITY_LABEL[i.liquidity]}
          </Badge>
          {i.maturity ? (
            <Badge>
              <CalendarClock aria-hidden className="size-3" /> Vence {formatDate(i.maturity)}
            </Badge>
          ) : null}
          {yieldLabel(i) ? <Badge tone="info">Rende {yieldLabel(i)}</Badge> : null}
          {i.goal ? <Badge tone="info">{i.goal}</Badge> : null}
        </div>
        <p className="text-muted text-xs">Aplicado em {formatDate(i.date)}</p>
      </CardContent>
    </Card>
  );
}
