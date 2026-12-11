import { Link } from 'react-router';
import {
  Area,
  AreaChart,
  Bar,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { Chip } from '@/components/ui';
import { monthLabel, monthLabelShort } from '@/lib/dates';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import type { ProjectionPoint, ProjectionResult } from '@/lib/projection';
import type { CategorySpending } from '@/services/types';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Cents } from '@/types/entities';

import { flowSummary, type FlowRow } from './dashboard-view';

const axisTick = { fill: 'var(--text-muted)', fontSize: 12 };

interface TooltipRow {
  label: string;
  value: Cents;
  color: string;
}

function ChartTooltip({ title, rows }: { title: string; rows: TooltipRow[] }) {
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="mb-1 font-medium first-letter:uppercase">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: r.color }} />
          <span className="text-muted">{r.label}</span>
          <span className="tabular ml-auto font-medium">{formatBRL(r.value)}</span>
        </p>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <ul aria-hidden className="text-muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            className={i.line ? 'h-0.5 w-4 rounded-full' : 'size-2.5 rounded-sm'}
            style={{ backgroundColor: i.color }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Receitas × despesas dos últimos 6 meses (barras) com a linha do saldo. Filtrado: só as despesas da categoria. */
export function CashFlowChart({ rows, categoryName }: { rows: FlowRow[]; categoryName: string | null }) {
  const reduced = useReducedMotionEffective();
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const filtered = categoryName !== null;

  return (
    <div className="flex flex-col gap-3">
      <Legend
        items={
          filtered
            ? [{ label: `Despesas · ${categoryName}`, color: 'var(--brand-500)' }]
            : [
                { label: 'Receitas', color: 'var(--success)' },
                { label: 'Despesas', color: 'var(--brand-500)' },
                { label: 'Saldo', color: 'var(--text-primary)', line: true },
              ]
        }
      />
      <div aria-hidden className="h-56 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: wide ? 8 : -8 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} interval={0} />
            <YAxis
              hide={!wide}
              width={84}
              tickLine={false}
              axisLine={false}
              tick={axisTick}
              tickFormatter={(v: number) => formatBRLCompact(v)}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              cursor={{ fill: 'var(--text-primary)', fillOpacity: 0.05 }}
              content={(props: TooltipContentProps) => {
                const row = props.payload[0]?.payload as FlowRow | undefined;
                if (!props.active || !row) return null;
                return (
                  <ChartTooltip
                    title={monthLabel(row.month)}
                    rows={
                      filtered
                        ? [{ label: categoryName, value: row.expenses, color: 'var(--brand-500)' }]
                        : [
                            { label: 'Receitas', value: row.income, color: 'var(--success)' },
                            { label: 'Despesas', value: row.expenses, color: 'var(--brand-500)' },
                            { label: 'Saldo', value: row.balance, color: 'var(--text-primary)' },
                          ]
                    }
                  />
                );
              }}
            />
            {filtered ? null : (
              <Bar
                dataKey="income"
                fill="var(--success)"
                radius={[4, 4, 0, 0]}
                maxBarSize={22}
                isAnimationActive={!reduced}
                animationDuration={400}
              />
            )}
            <Bar
              dataKey="expenses"
              fill="var(--brand-500)"
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
            {filtered ? null : (
              <Line
                dataKey="balance"
                type="monotone"
                stroke="var(--text-primary)"
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--text-primary)' }}
                isAnimationActive={!reduced}
                animationDuration={400}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-muted text-sm">{flowSummary(rows, categoryName)}</p>
      {/* O sr-only vai num div: em <table> ele não recorta e a tabela alarga a página */}
      <div className="sr-only">
        <table>
          <caption>Fluxo mensal</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              {filtered ? null : <th scope="col">Receitas</th>}
              <th scope="col">Despesas</th>
              {filtered ? null : <th scope="col">Saldo</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}>
                <th scope="row">{monthLabel(r.month)}</th>
                {filtered ? null : <td>{formatBRL(r.income)}</td>}
                <td>{formatBRL(r.expenses)}</td>
                {filtered ? null : <td>{formatBRL(r.balance)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type Slice = CategorySpending & { total: Cents };

/** Rosca de despesas por categoria. Clique numa fatia (ou no chip) filtra o resto da tela. */
export function CategoryDonut({
  slices,
  selected,
  onSelect,
}: {
  slices: Slice[];
  selected: string | null;
  onSelect: (categoryId: string | null) => void;
}) {
  const reduced = useReducedMotionEffective();
  const total = slices.reduce((s, c) => s + c.total, 0);
  const active = slices.find((s) => s.categoryId === selected);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative mx-auto aspect-square w-full max-w-56">
        <div aria-hidden className="absolute inset-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                // A cor de cada fatia vem do dado (cor da categoria); a não filtrada esmaece
                data={slices.map((s) => ({
                  ...s,
                  fill: s.color,
                  fillOpacity: selected === null || selected === s.categoryId ? 1 : 0.25,
                }))}
                dataKey="total"
                nameKey="name"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={slices.length > 1 ? 2 : 0}
                startAngle={90}
                endAngle={-270}
                stroke="var(--bg-surface)"
                isAnimationActive={!reduced}
                animationDuration={400}
                className="cursor-pointer outline-none"
                onClick={(_, index) => {
                  const slice = slices[index];
                  if (slice) onSelect(slice.categoryId === selected ? null : slice.categoryId);
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-muted text-xs">{active ? active.name : 'Total'}</span>
          <span className="font-display tabular text-lg font-semibold">{formatBRL(active ? active.total : total)}</span>
          {active ? (
            <span className="text-muted text-xs">{Math.round((active.total / total) * 100)}% do mês</span>
          ) : null}
        </div>
      </div>

      <ul aria-label="Filtrar a tela por categoria" className="flex flex-wrap gap-2">
        {slices.map((s) => (
          <li key={s.categoryId}>
            <Chip
              size="sm"
              dotColor={s.color}
              selected={selected === s.categoryId}
              onSelectedChange={(on) => {
                onSelect(on ? s.categoryId : null);
              }}
            >
              {`${s.name} · ${Math.round((s.total / total) * 100)}%`}
            </Chip>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Linha do saldo previsto para os próximos meses, com o alerta do primeiro mês negativo. */
export function MiniProjection({ projection }: { projection: ProjectionResult }) {
  const reduced = useReducedMotionEffective();
  const rows = projection.points.map((p) => ({ ...p, label: monthLabelShort(p.month) }));
  const last = projection.points.at(-1);
  const negative = projection.firstNegativeMonth;
  const stroke = negative ? 'var(--danger)' : 'var(--brand-500)';

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div aria-hidden className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} interval="preserveStartEnd" />
            <YAxis hide domain={['auto', 'auto']} />
            <ReferenceLine y={0} stroke="var(--border-control)" strokeDasharray="4 4" />
            <Tooltip
              cursor={{ stroke: 'var(--border-control)' }}
              content={(props: TooltipContentProps) => {
                const row = props.payload[0]?.payload as (typeof rows)[number] | undefined;
                if (!props.active || !row) return null;
                return (
                  <ChartTooltip
                    title={monthLabel(row.month)}
                    rows={[{ label: 'Saldo previsto', value: row.balance, color: stroke }]}
                  />
                );
              }}
            />
            <Area
              dataKey="balance"
              type="monotone"
              stroke={stroke}
              strokeWidth={2}
              fill={stroke}
              fillOpacity={0.12}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="text-sm">
        {negative ? (
          <span className="text-danger-text font-medium">
            Em {monthLabel(negative)} o saldo previsto fica negativo. Dá tempo de ajustar.
          </span>
        ) : last ? (
          <span className="text-muted">
            Se tudo seguir como está, você chega em {monthLabel(last.month)} com{' '}
            <span className="text-primary tabular font-medium">{formatBRL(last.balance)}</span>.
          </span>
        ) : null}
      </p>
      <ProjectionTable points={projection.points} />
      <Link to="/projecao" className="text-brand-text mt-auto text-sm font-medium underline-offset-4 hover:underline">
        Abrir a projeção completa
      </Link>
    </div>
  );
}

/** Saldo previsto mês a mês para leitores de tela (o gráfico é `aria-hidden`). */
export function ProjectionTable({ points }: { points: readonly ProjectionPoint[] }) {
  return (
    // O sr-only vai num div: em <table> ele não recorta e a tabela alarga a página
    <div className="sr-only">
      <table>
        <caption>Saldo previsto por mês</caption>
        <thead>
          <tr>
            <th scope="col">Mês</th>
            <th scope="col">Saldo previsto</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.month}>
              <th scope="row">{monthLabel(p.month)}</th>
              <td>{formatBRL(p.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
