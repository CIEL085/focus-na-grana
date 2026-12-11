import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';

import { formatBRL, formatBRLCompact } from '@/lib/money';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import type { CategorySlice } from './card-view';

const BAR_HEIGHT = 34;

/**
 * Compras por categoria da fatura: barras horizontais (magnitude) numa cor só, com a lista ao lado servindo de
 * tabela acessível. A cor da categoria aparece só no marcador da lista, como identidade.
 */
export function CategoryBreakdown({ slices }: { slices: CategorySlice[] }) {
  const reduced = useReducedMotionEffective();
  const total = slices.reduce((sum, s) => sum + s.total, 0);
  if (slices.length === 0) {
    return <p className="text-muted text-sm">Sem compras nesta fatura ainda.</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div aria-hidden style={{ height: slices.length * BAR_HEIGHT + 8 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={slices} layout="vertical" margin={{ top: 0, right: 64, bottom: 0, left: 0 }} barGap={2}>
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={110}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'var(--text-primary)', fillOpacity: 0.05 }}
              content={(props: TooltipContentProps) => <SliceTooltip {...props} />}
            />
            <Bar
              dataKey="total"
              fill="var(--brand-500)"
              radius={[0, 4, 4, 0]}
              barSize={18}
              isAnimationActive={!reduced}
              animationDuration={400}
              label={{
                position: 'right',
                fill: 'var(--text-primary)',
                fontSize: 12,
                formatter: (value: unknown) => (typeof value === 'number' ? formatBRLCompact(value) : ''),
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ul className="divide-border flex flex-col divide-y text-sm">
        {slices.map((s) => (
          <li key={s.categoryId} className="flex items-center gap-3 py-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="text-muted tabular text-xs">{Math.round((s.total / total) * 100)}%</span>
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
