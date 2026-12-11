import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn, IconButton, Tooltip } from '@/components/ui';
import { monthLabel, monthLabelShort } from '@/lib/dates';
import { currentMonth, usePeriod } from '@/stores/period';

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Seletor do mês de referência global (period store). */
export function MonthSwitcher({ className }: { className?: string }) {
  const month = usePeriod((s) => s.month);
  const previousMonth = usePeriod((s) => s.previousMonth);
  const nextMonth = usePeriod((s) => s.nextMonth);
  const resetToCurrentMonth = usePeriod((s) => s.resetToCurrentMonth);

  // "Dezembro de 2026" / "Dez/26": formatação pt-BR centralizada em src/lib
  const longLabel = capitalize(monthLabel(month));
  const shortLabel = capitalize(monthLabelShort(month));
  const isCurrent = month === currentMonth();

  const label = (
    <>
      <span className="hidden md:inline">{longLabel}</span>
      <span className="md:hidden">{shortLabel}</span>
    </>
  );

  return (
    <div role="group" aria-label="Mês de referência" className={cn('flex items-center gap-0.5', className)}>
      <IconButton label="Mês anterior" size="sm" onClick={previousMonth}>
        <ChevronLeft aria-hidden />
      </IconButton>
      {isCurrent ? (
        <span
          aria-live="polite"
          className="font-display tabular min-w-24 px-1.5 text-center text-sm font-semibold md:min-w-36"
        >
          {label}
        </span>
      ) : (
        <Tooltip content="Voltar para o mês atual">
          <button
            type="button"
            aria-live="polite"
            onClick={resetToCurrentMonth}
            className="font-display tabular hover:bg-primary/6 text-brand-text min-w-24 rounded-input px-1.5 py-1 text-center text-sm font-semibold transition-colors md:min-w-36"
          >
            {label}
          </button>
        </Tooltip>
      )}
      <IconButton label="Próximo mês" size="sm" onClick={nextMonth}>
        <ChevronRight aria-hidden />
      </IconButton>
    </div>
  );
}
