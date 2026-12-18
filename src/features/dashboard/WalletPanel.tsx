import { ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { Badge, Card, CardContent, cn, CountUp, durations, easeOut } from '@/components/ui';
import { monthLabel } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { MonthOverview, Wallet } from '@/services/types';
import type { Cents } from '@/types/entities';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { comparisonRatios, LEFTOVER_META, walletPhrase } from './dashboard-view';

/** Painel "Carteira × Despesas" (§4.1): o que tenho, o que devo no mês, a sobra e o patrimônio. */
export function WalletPanel({ overview, wallet }: { overview: MonthOverview; wallet: Wallet | undefined }) {
  const { expenses, netWorth, leftover, monthWallet } = overview;
  const meta = overview.leftoverStatus === null ? null : LEFTOVER_META[overview.leftoverStatus];
  // Mês futuro: a sobra parte da carteira projetada no início do mês, não da de hoje.
  const projected = monthWallet !== null && monthWallet !== overview.wallet;
  const titleId = useId();

  return (
    <Card className="overflow-hidden">
      <section aria-labelledby={titleId}>
        <CardContent className="flex flex-col gap-6">
          <h2 id={titleId} className="font-display text-base font-semibold">
            Carteira × Despesas · {monthLabel(overview.month)}
          </h2>

          <div className="grid gap-6 sm:grid-cols-3">
            <WalletFigure overview={overview} wallet={wallet} />

            <div className="flex flex-col gap-1">
              <span className="text-muted text-sm">Despesas do mês</span>
              <CountUp
                value={expenses.total}
                format={formatBRL}
                className="font-display text-2xl font-semibold lg:text-3xl"
              />
              <p className="text-sm">
                <span className="text-muted">Já pago </span>
                <span className="tabular font-medium">{formatBRL(expenses.paid)}</span>
                <span className="text-muted"> · a pagar </span>
                <span className="tabular font-medium">{formatBRL(expenses.toPay)}</span>
              </p>
              <p className="text-muted text-xs">
                Fixas {formatBRL(overview.fixed.paid + overview.fixed.toPay)} · variáveis{' '}
                {formatBRL(overview.variable.paid + overview.variable.toPay)} · faturas{' '}
                {formatBRL(overview.invoices.paid + overview.invoices.toPay)}
              </p>
            </div>

            {leftover !== null && meta ? (
              <div className="flex flex-col gap-1">
                <span className="text-muted flex items-center gap-2 text-sm">
                  Sobra prevista <Badge tone={meta.tone}>{meta.label}</Badge>
                </span>
                <CountUp
                  value={leftover}
                  format={formatBRL}
                  className={cn('font-display text-2xl font-semibold lg:text-3xl', meta.text)}
                />
                <p className="text-muted text-xs">
                  {projected
                    ? 'Carteira prevista no início do mês menos o que falta pagar.'
                    : 'Carteira menos o que falta pagar no mês.'}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="text-muted text-sm">Saldo do mês</span>
                <CountUp
                  value={overview.balance}
                  format={formatBRL}
                  className={cn(
                    'font-display text-2xl font-semibold lg:text-3xl',
                    overview.balance >= 0 ? 'text-success-text' : 'text-danger-text',
                  )}
                />
                <p className="text-muted text-xs">Realizado: receitas menos despesas do mês.</p>
              </div>
            )}
          </div>

          {monthWallet !== null && meta ? (
            <ComparisonBars wallet={monthWallet} projected={projected} toPay={expenses.toPay} barClass={meta.bar} />
          ) : null}

          <div className="bg-primary/5 rounded-input flex items-center gap-3 px-3 py-2">
            <img
              src={FOX_POSES[(leftover ?? overview.balance) >= 0 ? 'happy' : 'worried']}
              alt=""
              className="size-10 shrink-0"
            />
            <p className="text-sm font-medium">{walletPhrase(leftover, overview.balance)}</p>
          </div>

          <p className="text-muted border-border flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t pt-4 text-sm">
            <span>Patrimônio total</span>
            <span className="text-primary font-display tabular text-lg font-semibold">{formatBRL(netWorth.total)}</span>
            <span className="text-xs">
              = carteira {formatBRL(netWorth.wallet)} + investimentos {formatBRL(netWorth.investments)} − dívidas{' '}
              {formatBRL(netWorth.debts)} − faturas em aberto {formatBRL(netWorth.invoices)}
            </span>
          </p>
        </CardContent>
      </section>
    </Card>
  );
}

/** Total da carteira; o detalhe por conta abre ao passar o mouse ou ao tocar. */
function WalletFigure({ overview, wallet }: { overview: MonthOverview; wallet: Wallet | undefined }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const accounts = wallet?.accounts.filter((a) => a.includeInWallet && !a.archived) ?? [];

  // Toque fora ou Esc fecha
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={ref}
      className="relative flex flex-col gap-1"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false);
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen((v) => !v);
        }}
        className="text-muted hover:text-primary rounded-input -mx-1 flex w-fit items-center gap-1 px-1 text-sm"
      >
        Na carteira
        <ChevronDown aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      <CountUp value={overview.wallet} format={formatBRL} className="font-display text-2xl font-semibold lg:text-3xl" />
      <p className="text-muted text-xs">
        {accounts.length === 1 ? '1 conta' : `${accounts.length} contas`} somadas · toque para ver
      </p>
      <div
        id={listId}
        hidden={!open}
        className="border-border bg-elevated shadow-elevated rounded-card absolute top-full left-0 z-20 mt-2 w-72 max-w-[calc(100vw-3rem)] border p-3"
      >
        {accounts.length === 0 ? (
          <p className="text-muted text-sm">Nenhuma conta na carteira ainda.</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y text-sm">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center gap-2 py-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="tabular font-medium">{formatBRL(a.balance)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ComparisonBars({
  wallet,
  projected,
  toPay,
  barClass,
}: {
  wallet: Cents;
  projected: boolean;
  toPay: Cents;
  barClass: string;
}) {
  const reduced = useReducedMotionEffective();
  const ratios = comparisonRatios(wallet, toPay);
  const rows = [
    { label: projected ? 'Prevista' : 'Carteira', value: wallet, ratio: ratios.wallet, bar: 'bg-info' },
    { label: 'A pagar', value: toPay, ratio: ratios.toPay, bar: barClass },
  ];
  return (
    <div
      className="flex flex-col gap-2"
      role="img"
      aria-label={`${projected ? 'Carteira prevista' : 'Carteira'} ${formatBRL(wallet)}; a pagar no mês ${formatBRL(toPay)}`}
    >
      {rows.map((r) => (
        <div key={r.label} aria-hidden className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-xs">
          <span className="text-muted">{r.label}</span>
          <div className="bg-primary/8 h-3 overflow-hidden rounded-full">
            <motion.div
              className={cn('h-full w-full origin-left rounded-full', r.bar)}
              initial={{ scaleX: reduced ? r.ratio : 0 }}
              animate={{ scaleX: r.ratio }}
              transition={reduced ? { duration: 0 } : { duration: durations.slow, ease: easeOut }}
            />
          </div>
          <span className="tabular w-24 text-right font-medium">{formatBRL(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
