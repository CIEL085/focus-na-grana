import { Lightbulb } from 'lucide-react';
import { Link } from 'react-router';

import { CreditCard3D } from '@/components/card3d';
import { FOX_POSE_ALT, FOX_POSES } from '@/components/mascot/fox-poses';
import { Mascot } from '@/components/mascot/Mascot';
import { Badge, Button, cn, EmptyState, ProgressRing, Stagger, StaggerItem } from '@/components/ui';
import { LimitUsage } from '@/features/cards/card-bits';
import { formatDate, todayISO } from '@/lib/dates';
import type { GoalPace } from '@/lib/goals';
import { formatBRL } from '@/lib/money';
import type { UpcomingBill } from '@/lib/projection';
import type { CardUsage, GoalProgress } from '@/services/types';
import { useMascot, useMascotStore } from '@/stores/mascot';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

const MAX_BILLS = 6;

function billBadge(bill: UpcomingBill) {
  if (bill.status === 'overdue') return <Badge tone="danger">Atrasado</Badge>;
  if (bill.status === 'today') return <Badge tone="warning">Vence hoje</Badge>;
  return <Badge>{bill.daysUntil === 1 ? 'Amanhã' : `Em ${bill.daysUntil} dias`}</Badge>;
}

/** Próximos vencimentos (15 dias) e atrasados, com selo. */
export function UpcomingBillsList({ bills, filtered }: { bills: UpcomingBill[]; filtered: boolean }) {
  if (bills.length === 0) {
    return (
      <EmptyState
        className="py-4"
        illustration={<img src={FOX_POSES.happy} alt="" className="w-24" />}
        title={filtered ? 'Nada desta categoria vencendo' : 'Nada vencendo nos próximos 15 dias'}
        description="Pode respirar tranquilo por aqui."
      />
    );
  }
  const shown = bills.slice(0, MAX_BILLS);
  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-border flex flex-col divide-y">
        {shown.map((bill) => {
          const body = (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{bill.description}</p>
                <p className="text-muted text-xs">{formatDate(bill.dueDate, "d 'de' MMM")}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="tabular text-sm font-semibold">{formatBRL(bill.amount)}</span>
                {billBadge(bill)}
              </div>
            </>
          );
          return (
            <li key={bill.id}>
              {bill.kind === 'invoice' && bill.cardId ? (
                <Link
                  to={`/cartoes/${bill.cardId}`}
                  className="hover:bg-primary/5 rounded-input -mx-2 flex items-center gap-3 px-2 py-2.5"
                >
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 py-2.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {bills.length > shown.length ? (
        <p className="text-muted text-xs">E mais {bills.length - shown.length} nos próximos dias.</p>
      ) : null}
      {filtered ? <p className="text-muted text-xs">Faturas de cartão aparecem só sem o filtro de categoria.</p> : null}
    </div>
  );
}

/** Mini-cartões com a barra do limite disponível (mesma regra de cor da tela de cartões). */
export function CardsUsageList({ usage }: { usage: CardUsage[] }) {
  if (usage.length === 0) {
    return (
      <EmptyState
        className="py-4"
        illustration={<img src={FOX_POSES.sleeping} alt="" className="w-24" />}
        title="Nenhum cartão ainda"
        action={
          <Button asChild variant="secondary" size="sm">
            <Link to="/cartoes">Cadastrar cartão</Link>
          </Button>
        }
      />
    );
  }
  return (
    <Stagger className="flex flex-col gap-3">
      {usage.map((u) => (
        <StaggerItem key={u.card.id}>
          <Link
            to={`/cartoes/${u.card.id}`}
            className="hover:bg-primary/5 rounded-input -mx-2 flex items-center gap-3 px-2 py-1.5"
          >
            <CreditCard3D card={u.card} interactive={false} className="w-20 shrink-0 sm:w-24" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="truncate text-sm font-medium">
                {u.card.nickname} <span className="text-muted font-normal">· final {u.card.last4}</span>
              </p>
              <LimitUsage usage={u} compact />
            </div>
          </Link>
        </StaggerItem>
      ))}
    </Stagger>
  );
}

const PACE: Record<GoalPace, { tone: 'success' | 'warning' | 'info'; label: string }> = {
  onTrack: { tone: 'info', label: 'No ritmo' },
  ahead: { tone: 'success', label: 'Adiantada' },
  behind: { tone: 'warning', label: 'Um pouco atrás' },
  done: { tone: 'success', label: 'Concluída' },
};

/** As 3 metas prioritárias: anel de progresso, quanto falta e quanto guardar por mês. */
export function PriorityGoalsList({ goals }: { goals: GoalProgress[] }) {
  if (goals.length === 0) {
    return (
      <EmptyState
        className="py-4"
        illustration={<img src={FOX_POSES.thinking} alt="" className="w-24" />}
        title="Nenhuma meta ativa"
        description="Uma meta com prazo ajuda a dar destino para o que sobra."
        action={
          <Button asChild variant="secondary" size="sm">
            <Link to="/metas">Criar uma meta</Link>
          </Button>
        }
      />
    );
  }
  return (
    <Stagger className="grid gap-3 sm:grid-cols-3">
      {goals.map((g) => {
        // floor: 99,5% não pode aparecer como 100% numa meta que ainda não fechou.
        const pct = Math.floor(g.progress * 100);
        const remaining = Math.max(0, g.target - g.current);
        const pace = PACE[g.pace];
        return (
          <StaggerItem key={g.goal.id}>
            <Link
              to={`/metas/${g.goal.id}`}
              className="border-border hover:border-brand-500/40 rounded-input flex h-full flex-col items-center gap-2 border p-4 text-center transition-colors"
            >
              <ProgressRing
                value={pct}
                size={80}
                label={`Progresso da meta ${g.goal.name}`}
                valueText={`${pct}%, faltam ${formatBRL(remaining)}`}
              >
                <span className="font-display tabular text-base font-semibold">{pct}%</span>
              </ProgressRing>
              <p className="line-clamp-2 text-sm font-medium">{g.goal.name}</p>
              <Badge tone={pace.tone}>{pace.label}</Badge>
              <p className="text-muted text-xs">
                Faltam <span className="text-primary tabular font-medium">{formatBRL(remaining)}</span>
                {g.goal.deadline < todayISO() ? ` · prazo passou em ${formatDate(g.goal.deadline)}` : null}
                {g.goal.deadline >= todayISO() && g.monthlyNeeded > 0 ? (
                  <>
                    {' '}
                    · {g.goal.fundingMode === 'linkedDebt' ? 'pague' : 'guarde'}{' '}
                    <span className="text-primary tabular font-medium">{formatBRL(g.monthlyNeeded)}</span> por mês
                    {g.goal.fundingMode === 'linkedDebt' ? ' (a parcela)' : ''}
                  </>
                ) : null}
              </p>
            </Link>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

/** Card do Fox: a reação do momento e a dica (a mesma do balão), com botão para outra. */
export function MascotCard() {
  const { state } = useMascot();
  const reduced = useReducedMotionEffective();
  const tip = useMascotStore((s) => s.tip);
  const nextTip = useMascotStore((s) => s.nextTip);
  return (
    <div className="flex flex-1 flex-col items-center gap-3 text-center sm:flex-row sm:text-left lg:flex-col lg:text-center">
      <div className="size-28 shrink-0">
        <Mascot state={state} reduced={reduced} />
      </div>
      <div className="flex flex-col items-center gap-3 sm:items-start lg:items-center">
        <p aria-live="polite" className={cn('text-sm leading-relaxed', !tip.text && 'text-muted')}>
          <span className="sr-only">{FOX_POSE_ALT[state]}: </span>
          {tip.text || 'Fazendo as contas do mês…'}
        </p>
        <Button
          size="sm"
          variant="secondary"
          icon={<Lightbulb />}
          onClick={() => {
            nextTip({ force: true });
          }}
        >
          Outra dica
        </Button>
      </div>
    </div>
  );
}
