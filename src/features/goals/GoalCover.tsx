import { cn } from '@/components/ui';
import { CategoryGlyph } from '@/features/customize/CategoryVisuals';
import type { Goal } from '@/types/entities';

import { coverKey } from './goals-view';

// Imagem padrão por tipo (`cover-<tipo>.webp`); tipo sem arquivo cai no gradiente.
const COVER_FILES = import.meta.glob<string>('@/assets/goals/cover-*.webp', { eager: true, import: 'default' });
const coverUrl = (key: string): string | undefined =>
  Object.entries(COVER_FILES).find(([path]) => path.endsWith(`/cover-${key}.webp`))?.[1];

/** Capa da meta: imagem do tipo (ou a escolhida) ou um gradiente com a cor da meta. Decorativa. */
export function GoalCover({
  goal,
  className,
  showIcon = true,
}: {
  goal: Pick<Goal, 'cover' | 'kind' | 'color' | 'icon'>;
  className?: string;
  showIcon?: boolean;
}) {
  const key = coverKey(goal);
  const url = key === 'gradient' ? undefined : coverUrl(key);
  return (
    <div
      aria-hidden
      className={cn('relative overflow-hidden', className)}
      style={
        url
          ? undefined
          : {
              backgroundImage: `linear-gradient(135deg, color-mix(in oklab, ${goal.color} 70%, var(--bg-elevated)), color-mix(in oklab, ${goal.color} 25%, var(--bg-surface)))`,
            }
      }
    >
      {url ? <img src={url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : null}
      {showIcon ? (
        <span
          className="bg-surface/90 shadow-card absolute bottom-2 left-2 grid size-9 place-items-center rounded-full [&_svg]:size-4.5"
          style={{ color: goal.color }}
        >
          <CategoryGlyph icon={goal.icon} />
        </span>
      ) : null}
    </div>
  );
}
