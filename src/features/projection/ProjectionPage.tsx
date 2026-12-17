import { AlertTriangle, CheckCircle2, Info, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Line,
  LineChart,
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
  Button,
  Card,
  CardContent,
  cn,
  EmptyState,
  FormField,
  PageHeader,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { Loadable, SectionCard } from '@/features/dashboard/bits';
import {
  addMonthsToMonth,
  financialMonthOf,
  financialMonthStart,
  monthLabel,
  monthLabelShort,
  monthOf,
  todayISO,
} from '@/lib/dates';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import { movesWallet, variableAverageByCategory, type ProjectionResult } from '@/lib/projection';
import {
  useAccounts,
  useCategories,
  useSettings,
  useGoalsProgress,
  useProjection,
  useProjectionScenario,
  useTransactions,
} from '@/services/queries';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Cents } from '@/types/entities';

import {
  chartRows,
  chartSummary,
  compareProjections,
  EMPTY_SCENARIO,
  forecastGoals,
  goalForecastText,
  isScenarioEmpty,
  projectionAlerts,
  toProjectionScenario,
  type ChartRow,
  type Comparison,
  type Horizon,
  type ScenarioForm,
} from './projection-view';
import { ScenarioSlider } from './ScenarioSlider';

const HORIZONS = [
  { value: '6', label: '6 meses' },
  { value: '12', label: '12 meses' },
  { value: '24', label: '24 meses' },
] as const;

const CURRENT_COLOR = 'var(--brand-500)';
const SIMULATED_COLOR = 'var(--info)';
const axisTick = { fill: 'var(--text-muted)', fontSize: 12 };

/** /projecao (§4.6): saldo acumulado dos próximos meses, simulador de cenários, alertas e metas. */
export function ProjectionPage() {
  const [horizon, setHorizon] = useState<Horizon>('12');
  const months = Number(horizon);
  // `draft` acompanha o dedo; `committed` vai para a consulta (ao soltar o slider)
  const [draft, setDraft] = useState<ScenarioForm>(EMPTY_SCENARIO);
  const [committed, setCommitted] = useState<ScenarioForm>(EMPTY_SCENARIO);
  const current = useProjection(months);
  const simulated = useProjectionScenario(months, toProjectionScenario(committed));
  const withScenario = !isScenarioEmpty(committed);

  const reset = () => {
    setDraft(EMPTY_SCENARIO);
    setCommitted(EMPTY_SCENARIO);
  };
  const change = (patch: Partial<ScenarioForm>, commit: boolean) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (commit) setCommitted((c) => ({ ...c, ...patch }));
  };

  let body;
  if (current.isPending) {
    body = (
      <div aria-busy className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <span className="sr-only">Calculando sua projeção…</span>
        <Skeleton className="rounded-card h-96" />
        <Skeleton className="rounded-card h-96" />
      </div>
    );
  } else if (current.isError) {
    body = <LoadError what="sua projeção" onRetry={() => void current.refetch()} />;
  } else if (current.data.points.every((p) => p.balance === 0 && p.income === 0 && p.expenses === 0)) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.thinking} alt="" className="w-40" />}
        title="Ainda não tenho o que projetar"
        description="Cadastre suas contas, ganhos e despesas fixas que eu mostro quanto deve sobrar nos próximos meses."
        action={
          <Button asChild>
            <Link to="/carteira">Ir para a carteira</Link>
          </Button>
        }
      />
    );
  } else {
    const sim = withScenario ? (simulated.data ?? current.data) : current.data;
    const rows = chartRows(current.data.points, sim.points);
    const horizonLabel = HORIZONS.find((h) => h.value === horizon)?.label ?? `${months} meses`;
    body = (
      <>
        {/* No celular o simulador vem logo depois do gráfico; no desktop fica na coluna da direita */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <SectionCard
            title="Saldo acumulado"
            description="A partir da carteira de hoje, somando o que entra e tirando o que sai mês a mês."
          >
            <ProjectionChart rows={rows} withScenario={withScenario} recalculating={simulated.isPlaceholderData} />
          </SectionCard>
          <Simulator
            className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
            draft={draft}
            withScenario={withScenario}
            onChange={change}
            onReset={reset}
          />
          <ComparisonTiles comparison={compareProjections(current.data, sim)} withScenario={withScenario} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Alerts current={current.data} simulated={withScenario ? sim : null} horizonLabel={horizonLabel} />
          <GoalsInScenario extraMonthly={committed.extraContribution * 100} withScenario={withScenario} />
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Projeção"
        description="Quanto deve sobrar nos próximos meses se tudo seguir como está: receitas, fixas, parcelas dos cartões, a média dos seus gastos variáveis e os aportes das metas."
        actions={
          <SegmentedControl label="Período da projeção" options={HORIZONS} value={horizon} onValueChange={setHorizon} />
        }
      />
      {body}
    </div>
  );
}

// ----------------------------------------------------------------------- gráfico

function ProjectionChart({
  rows,
  withScenario,
  recalculating,
}: {
  rows: ChartRow[];
  withScenario: boolean;
  recalculating: boolean;
}) {
  const reduced = useReducedMotionEffective();
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const data = rows.map((r) => ({ ...r, label: monthLabelShort(r.month) }));
  const summary = chartSummary(rows, withScenario);

  return (
    <div className="flex flex-col gap-3">
      <ul aria-hidden className="text-muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: CURRENT_COLOR }} />
          Como está hoje
        </li>
        {withScenario ? (
          <li className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: SIMULATED_COLOR }} />
            Com o cenário
          </li>
        ) : null}
      </ul>
      <div aria-hidden className={cn('h-64 transition-opacity duration-150 sm:h-72', recalculating && 'opacity-70')}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: wide ? 8 : -8 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={16} />
            <YAxis
              hide={!wide}
              width={96}
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={(v: number) => formatBRLCompact(v)}
              domain={['auto', 'auto']}
            />
            <ReferenceLine y={0} stroke="var(--border-control)" strokeDasharray="4 4" />
            <Tooltip
              cursor={{ stroke: 'var(--border-control)' }}
              content={(props: TooltipContentProps) => {
                const row = props.payload[0]?.payload as ChartRow | undefined;
                if (!props.active || !row) return null;
                return <RowTooltip row={row} withScenario={withScenario} />;
              }}
            />
            <Line
              dataKey="current"
              type="monotone"
              stroke={CURRENT_COLOR}
              strokeWidth={2.5}
              dot={false}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
            {withScenario ? (
              <Line
                dataKey="simulated"
                type="monotone"
                stroke={SIMULATED_COLOR}
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={false}
                isAnimationActive={!reduced}
                animationDuration={400}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-muted text-sm" aria-live="polite">
        {summary}
      </p>
      {/* O sr-only vai num div: em <table> ele não recorta e a tabela alarga a página */}
      <div className="sr-only">
        <table>
          <caption>Saldo previsto mês a mês</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Como está hoje</th>
              {withScenario ? <th scope="col">Com o cenário</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}>
                <th scope="row">{monthLabel(r.month)}</th>
                <td>{formatBRL(r.current)}</td>
                {withScenario ? <td>{formatBRL(r.simulated)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RowTooltip({ row, withScenario }: { row: ChartRow; withScenario: boolean }) {
  const lines = [{ label: 'Como está hoje', value: row.current, color: CURRENT_COLOR }];
  if (withScenario) lines.push({ label: 'Com o cenário', value: row.simulated, color: SIMULATED_COLOR });
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="mb-1 font-medium first-letter:uppercase">{monthLabel(row.month)}</p>
      {lines.map((l) => (
        <p key={l.label} className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
          <span className="text-muted">{l.label}</span>
          <span className={cn('tabular ml-auto font-medium', l.value < 0 && 'text-danger-text')}>
            {formatBRL(l.value)}
          </span>
        </p>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- comparativo

function Money({ value, className }: { value: Cents; className?: string }) {
  return <span className={cn('tabular', value < 0 && 'text-danger-text', className)}>{formatBRL(value)}</span>;
}

function ComparisonTiles({ comparison, withScenario }: { comparison: Comparison; withScenario: boolean }) {
  const { current, simulated, difference } = comparison;
  const tiles = [
    {
      title: 'Saldo final',
      now: <Money value={current.final} />,
      sim: <Money value={simulated.final} />,
    },
    {
      title: 'Menor saldo',
      now: (
        <>
          <Money value={current.min} />
          {current.minMonth ? (
            <span className="text-muted block text-xs font-normal">em {monthLabel(current.minMonth)}</span>
          ) : null}
        </>
      ),
      sim: (
        <>
          <Money value={simulated.min} />
          {simulated.minMonth ? <span className="text-muted"> em {monthLabelShort(simulated.minMonth)}</span> : null}
        </>
      ),
    },
  ];

  return (
    <section aria-label="Comparativo" className="grid gap-4 sm:grid-cols-3">
      {tiles.map((t) => (
        <Card key={t.title}>
          <CardContent className="flex flex-col gap-1">
            <h3 className="text-muted text-sm">{t.title}</h3>
            <p className="font-display text-xl font-semibold">{t.now}</p>
            {withScenario ? (
              <p className="text-sm">
                <span className="text-muted">Com o cenário: </span>
                <span className="font-medium">{t.sim}</span>
              </p>
            ) : null}
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardContent className="flex flex-col gap-1">
          <h3 className="text-muted text-sm">Diferença no fim</h3>
          {withScenario ? (
            <>
              <p className={cn('font-display tabular text-xl font-semibold', difference > 0 && 'text-success-text')}>
                {difference > 0 ? '+' : difference < 0 ? '−' : ''}
                {formatBRL(Math.abs(difference))}
              </p>
              <p className="text-muted text-xs">
                {difference < 0
                  ? 'O aporte sai do saldo, mas vai para as suas metas.'
                  : 'A mais no saldo final com o cenário.'}
              </p>
            </>
          ) : (
            <p className="text-muted text-sm">Mexa no simulador para comparar.</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------- simulador

function Simulator({
  className,
  draft,
  withScenario,
  onChange,
  onReset,
}: {
  className?: string;
  draft: ScenarioForm;
  withScenario: boolean;
  onChange: (patch: Partial<ScenarioForm>, commit: boolean) => void;
  onReset: () => void;
}) {
  const today = todayISO();
  const startDay = useSettings().data?.monthStartDay ?? 1;
  const start = financialMonthOf(today, startDay);
  const categories = useCategories();
  const accounts = useAccounts();
  const transactions = useTransactions({ from: financialMonthStart(addMonthsToMonth(start, -3), startDay), to: today });
  const loading = categories.isPending || transactions.isPending || accounts.isPending;
  const options = useMemo(() => {
    if (!categories.data || !transactions.data || !accounts.data) return [];
    const names = new Map(categories.data.map((c) => [c.id, c]));
    // Mesma média da projeção: conta fora da carteira (ex.: vale-refeição) não entra no corte.
    return [
      ...variableAverageByCategory(transactions.data.filter(movesWallet(accounts.data)), start, undefined, startDay),
    ]
      .filter(([, avg]) => avg > 0)
      .map(([id, avg]) => ({ id, avg, name: names.get(id)?.name ?? 'Sem categoria', color: names.get(id)?.color }))
      .sort((a, b) => b.avg - a.avg);
  }, [categories.data, transactions.data, accounts.data, start, startDay]);
  const selected = options.find((o) => o.id === draft.categoryId);
  const cutValue = selected ? Math.round((selected.avg * draft.cutPercent) / 100) : 0;

  return (
    <SectionCard
      className={className ?? ''}
      title="Simulador de cenários"
      description="E se…? Mexa nos controles e veja a linha tracejada mudar."
      action={
        <Button size="sm" variant="ghost" icon={<RotateCcw />} disabled={!withScenario} onClick={onReset}>
          Resetar
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <FormField label="Cortar gastos variáveis em">
            <Select
              value={draft.categoryId ?? ''}
              disabled={options.length === 0}
              onValueChange={(id) => {
                onChange({ categoryId: id }, true);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={loading ? 'Carregando categorias…' : 'Escolha a categoria'} />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name} · média de {formatBRL(o.avg)}/mês
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <ScenarioSlider
            label="Quanto cortar"
            valueText={`${draft.cutPercent}%`}
            value={draft.cutPercent}
            max={100}
            step={5}
            disabled={!selected}
            description={
              options.length === 0 && !loading
                ? 'Sem gastos variáveis nos últimos 3 meses para simular um corte.'
                : selected
                  ? `Cerca de ${formatBRL(cutValue)} a menos por mês em ${selected.name}.`
                  : 'Escolha uma categoria para liberar o corte.'
            }
            onChange={(v) => {
              onChange({ cutPercent: v }, false);
            }}
            onCommit={(v) => {
              onChange({ cutPercent: v }, true);
            }}
          />
        </div>
        <ScenarioSlider
          label="Ganhar a mais por mês"
          valueText={formatBRL(draft.extraIncome * 100)}
          value={draft.extraIncome}
          max={5000}
          step={50}
          description="Um freela, uma renda extra ou um aumento."
          onChange={(v) => {
            onChange({ extraIncome: v }, false);
          }}
          onCommit={(v) => {
            onChange({ extraIncome: v }, true);
          }}
        />
        <ScenarioSlider
          label="Aportar a mais por mês"
          valueText={formatBRL(draft.extraContribution * 100)}
          value={draft.extraContribution}
          max={5000}
          step={50}
          description="Dinheiro guardado todo mês: sai do saldo e vai para as metas, da mais prioritária para as próximas."
          onChange={(v) => {
            onChange({ extraContribution: v }, false);
          }}
          onCommit={(v) => {
            onChange({ extraContribution: v }, true);
          }}
        />
      </div>
    </SectionCard>
  );
}

// ------------------------------------------------------------------ alertas e metas

const ALERT_ICON = { danger: AlertTriangle, success: CheckCircle2, info: Info } as const;
const ALERT_TEXT = { danger: 'text-danger-text', success: 'text-success-text', info: 'text-info-text' } as const;

function Alerts({
  current,
  simulated,
  horizonLabel,
}: {
  current: ProjectionResult;
  simulated: ProjectionResult | null;
  horizonLabel: string;
}) {
  return (
    <SectionCard title="Alertas">
      <ul className="flex flex-col gap-3" aria-live="polite">
        {projectionAlerts(current, simulated, horizonLabel).map((a) => {
          const Icon = ALERT_ICON[a.tone];
          return (
            <li key={a.text} className="flex items-start gap-3 text-sm">
              <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', ALERT_TEXT[a.tone])} />
              <span>{a.text}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function GoalsInScenario({ extraMonthly, withScenario }: { extraMonthly: Cents; withScenario: boolean }) {
  const goals = useGoalsProgress();
  const start = monthOf(todayISO());
  return (
    <SectionCard
      title="Metas neste cenário"
      description={withScenario ? undefined : 'Com o aporte de hoje. Aumente o aporte no simulador para ver mudar.'}
    >
      <Loadable query={goals} what="suas metas" skeleton={<Skeleton className="h-24" />}>
        {(list) => {
          const now = forecastGoals(list, start, 0);
          const sim = forecastGoals(list, start, extraMonthly);
          if (sim.length === 0) {
            return (
              <p className="text-muted text-sm">
                Nenhuma meta ativa por aqui.{' '}
                <Link to="/metas" className="text-brand-text font-medium underline-offset-4 hover:underline">
                  Crie uma meta
                </Link>{' '}
                e eu mostro quando você chega lá.
              </p>
            );
          }
          return (
            <ul className="flex flex-col gap-3" aria-live="polite">
              {sim.map((f) => (
                <li key={f.goalId} className="flex items-start gap-3 text-sm">
                  {/* Cor da meta vem do dado */}
                  <span
                    aria-hidden
                    className="mt-1.5 size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: f.color }}
                  />
                  <span>
                    {goalForecastText(
                      f,
                      now.find((n) => n.goalId === f.goalId),
                      withScenario,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </Loadable>
    </SectionCard>
  );
}
