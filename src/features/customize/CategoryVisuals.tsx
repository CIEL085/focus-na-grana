import { createElement } from 'react';
import { Pie, PieChart, ResponsiveContainer } from 'recharts';

import { cn } from '@/components/ui';
import { formatBRL } from '@/lib/money';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { iconFor } from './category-icons';
import { readableInk } from './color';

/** Ícone (nome Lucide do dado) desenhado pela lista curada. */
export function CategoryGlyph({ icon, className }: { icon: string; className?: string }) {
  return createElement(iconFor(icon), { 'aria-hidden': true, className });
}

/** Ícone da categoria num círculo tingido com a cor do dado (mesmo visual do EntityIcon das listas). */
export function CategoryIcon({ icon, color, size = 'md' }: { icon: string; color: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center rounded-full',
        size === 'sm' ? 'size-7 [&_svg]:size-3.5' : 'size-9 [&_svg]:size-4.5',
      )}
      style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color }}
    >
      <CategoryGlyph icon={icon} />
    </span>
  );
}

/** Chip preenchido com a cor da categoria; o texto é preto ou branco, o que der contraste AA. */
export function CategoryChip({ name, color, icon }: { name: string; color: string; icon: string }) {
  return (
    <span
      className="rounded-chip inline-flex h-8 max-w-full items-center gap-1.5 px-3 text-sm font-semibold"
      style={{ backgroundColor: color, color: readableInk(color) }}
    >
      <CategoryGlyph icon={icon} className="size-3.5 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Valores fictícios só para a prévia mostrar a categoria "em uso". */
const PREVIEW_AMOUNT = 48_790;
const PREVIEW_SHARE = 0.32;

/** Prévia ao vivo: como a categoria aparece no chip, numa linha de lista e numa fatia do gráfico. */
export function CategoryPreview({
  name,
  color,
  icon,
  kindLabel,
}: {
  name: string;
  color: string;
  icon: string;
  kindLabel: string;
}) {
  const reduced = useReducedMotionEffective();
  const label = name.trim() || 'Nova categoria';
  const slices = [
    { name: label, value: PREVIEW_SHARE, fill: color },
    { name: 'Outras', value: 1 - PREVIEW_SHARE, fill: 'var(--border)' },
  ];

  return (
    <div className="bg-canvas border-border rounded-card flex flex-col gap-4 border p-4" aria-label="Prévia">
      <p className="text-muted text-xs font-medium tracking-wide uppercase">Prévia</p>
      <div>
        <p className="text-muted mb-2 text-xs">Chip</p>
        <CategoryChip name={label} color={color} icon={icon} />
      </div>
      <div>
        <p className="text-muted mb-2 text-xs">Na lista</p>
        <div className="bg-surface border-border rounded-input flex items-center gap-3 border px-3 py-2.5">
          <CategoryIcon icon={icon} color={color} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{label}</p>
            <p className="text-muted truncate text-xs">{kindLabel} · hoje</p>
          </div>
          <span className="tabular text-sm font-semibold">{formatBRL(PREVIEW_AMOUNT)}</span>
        </div>
      </div>
      <div>
        <p className="text-muted mb-2 text-xs">No gráfico</p>
        <div className="flex items-center gap-4">
          <div aria-hidden className="size-24 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="58%"
                  outerRadius="95%"
                  paddingAngle={2}
                  startAngle={90}
                  endAngle={-270}
                  stroke="var(--bg-base)"
                  isAnimationActive={!reduced}
                  animationDuration={300}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <p className="flex min-w-0 items-center gap-2 text-sm">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span className="truncate">{label}</span>
            <span className="text-muted tabular shrink-0">{Math.round(PREVIEW_SHARE * 100)}%</span>
          </p>
        </div>
      </div>
    </div>
  );
}
