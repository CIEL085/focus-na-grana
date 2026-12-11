import { ArrowDownRight, ArrowUpRight, PiggyBank, Scale } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  Button,
  Card,
  CardContent,
  cn,
  CountUp,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  ProgressBar,
  ProgressRing,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { formatBRL } from '@/lib/money';
import type { HealthScore, ScoreLevel } from '@/lib/score';
import type { Cents } from '@/types/entities';

const SCORE_TONE: Record<ScoreLevel, 'success' | 'info' | 'warning' | 'danger'> = {
  great: 'success',
  good: 'info',
  attention: 'warning',
  care: 'danger',
};

const formatScore = (n: number) => String(Math.round(n));

function Kpi({ label, value, icon, hint }: { label: string; value: Cents; icon: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-1 p-4 sm:p-5">
        <span className="text-muted flex items-center justify-between gap-2 text-sm">
          {label}
          <span aria-hidden className="text-muted [&_svg]:size-4">
            {icon}
          </span>
        </span>
        <CountUp
          value={value}
          format={formatBRL}
          className={cn('font-display text-xl font-semibold sm:text-2xl', value < 0 && 'text-danger-text')}
        />
        {hint ? <span className="text-muted text-xs">{hint}</span> : null}
      </CardContent>
    </Card>
  );
}

export interface KpiValues {
  balance: Cents;
  income: { received: Cents; expected: Cents; total: Cents };
  expenses: Cents;
  /** Nome da categoria filtrada (as despesas mostram só ela). */
  expensesCategory: string | null;
  invested: Cents;
  investedApplied: Cents;
}

/** KPIs do mês (§4.1) com contagem animada. O score abre a explicação dos fatores. */
export function Kpis({ values, score }: { values: KpiValues; score: HealthScore | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Kpi
        label="Saldo do mês"
        value={values.balance}
        icon={<Scale />}
        hint={values.balance >= 0 ? 'Receitas menos despesas' : 'As despesas passaram as receitas'}
      />
      <Kpi
        label="Receitas"
        value={values.income.total}
        icon={<ArrowUpRight />}
        hint={`${formatBRL(values.income.received)} recebidos`}
      />
      <Kpi
        label={values.expensesCategory ? `Despesas · ${values.expensesCategory}` : 'Despesas'}
        value={values.expenses}
        icon={<ArrowDownRight />}
        hint={values.expensesCategory ? 'Só a categoria filtrada' : 'Fixas, variáveis e faturas'}
      />
      <Kpi
        label="Total investido"
        value={values.invested}
        icon={<PiggyBank />}
        hint={`${formatBRL(values.investedApplied)} aplicados`}
      />
      <ScoreKpi score={score} />
    </div>
  );
}

function ScoreKpi({ score }: { score: HealthScore | null }) {
  return (
    <Card className="col-span-2 h-full md:col-span-1">
      <CardContent className="flex h-full items-center gap-4 p-4 sm:p-5">
        {score ? (
          <>
            <ProgressRing
              value={score.score}
              size={64}
              thickness={7}
              tone={SCORE_TONE[score.level]}
              label="Score de saúde financeira"
              valueText={`${score.score} de 100, ${score.levelLabel}`}
            >
              <CountUp value={score.score} format={formatScore} className="font-display text-lg font-semibold" />
            </ProgressRing>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <span className="text-muted text-sm">Saúde financeira</span>
              <span className="font-medium">{score.levelLabel}</span>
              <ScoreDialog score={score} />
            </div>
          </>
        ) : (
          <p className="text-muted text-sm">Calculando o score…</p>
        )}
      </CardContent>
    </Card>
  );
}

function ScoreDialog({ score }: { score: HealthScore }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs">
          Ver os fatores
        </Button>
      </DialogTrigger>
      <ScoreDialogBody score={score} />
    </Dialog>
  );
}

function ScoreDialogBody({ score }: { score: HealthScore }) {
  return (
    <ResponsiveDialogContent>
      <DialogHeader>
        <DialogTitle>Score de saúde: {score.score} de 100</DialogTitle>
        <DialogDescription>
          Cinco fatores somam até 100 pontos. É um termômetro para se orientar, não uma nota sobre você.
        </DialogDescription>
      </DialogHeader>
      <ul className="mt-4 flex flex-col gap-4">
        {score.factors.map((f) => (
          <li key={f.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{f.label}</span>
              <span className="tabular text-muted">
                {f.points}/{f.max}
              </span>
            </div>
            <ProgressBar
              value={f.points}
              max={f.max}
              size="sm"
              tone={f.points / f.max >= 0.7 ? 'success' : f.points / f.max >= 0.4 ? 'warning' : 'danger'}
              label={f.label}
              valueText={`${f.points} de ${f.max} pontos`}
            />
            <p className="text-muted text-xs">{f.message}</p>
          </li>
        ))}
      </ul>
    </ResponsiveDialogContent>
  );
}
