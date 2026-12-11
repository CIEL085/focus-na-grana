import { useState, type ReactNode } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { cn, FormField, Input, ProgressBar, SegmentedControl, Skeleton } from '@/components/ui';
import { SectionCard } from '@/features/dashboard/bits';
import { formatBRL, formatBRLCompact, parseBRL } from '@/lib/money';
import { useCashFlow, useInvestments } from '@/services/queries';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Cents } from '@/types/entities';

import {
  compoundInterest,
  MAX_MONTHS,
  monthlyRateOf,
  monthlyToReach,
  parseMonths,
  parsePercent,
  reservePlan,
  type CompoundPoint,
  type RateUnit,
} from './calculator-math';
import { averageExpensesFrom, reserveAmountOf } from './tips-view';

const RATE_UNITS = [
  { value: 'month', label: 'ao mês' },
  { value: 'year', label: 'ao ano' },
] as const;

const MONEY_ERROR = 'Use um valor como 1.500,00.';
const POSITIVE_ERROR = 'Informe um valor maior que zero.';
const RATE_ERROR = 'Use um percentual de 0 a 100, como 0,8.';
const MONTHS_ERROR = `Use um prazo de 1 a ${MAX_MONTHS} meses.`;

/** Campo de dinheiro opcional: vazio vale zero; negativo ou inválido vira erro. */
function readMoney(text: string): Cents | null {
  if (text.trim() === '') return 0;
  const cents = parseBRL(text);
  return cents === null || cents < 0 ? null : cents;
}

const toInput = (cents: Cents) => formatBRL(cents).replace('R$', '').trim();

const yearsHint = (months: number | null) =>
  months !== null && months >= 12
    ? `${Math.floor(months / 12)} ${months >= 24 ? 'anos' : 'ano'}${months % 12 ? ` e ${months % 12} ${months % 12 === 1 ? 'mês' : 'meses'}` : ''}`
    : undefined;

export function Calculators() {
  return (
    <div className="flex flex-col gap-6">
      <CompoundCalculator />
      <div className="grid gap-6 lg:grid-cols-2">
        <GoalCalculator />
        <ReserveCalculator />
      </div>
    </div>
  );
}

function MoneyField({
  label,
  value,
  onChange,
  description,
  positive = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  description?: ReactNode;
  /** O resultado depende de um valor maior que zero: vazio ou zero também vira erro destacado. */
  positive?: boolean;
}) {
  const cents = readMoney(value);
  const error = cents === null ? MONEY_ERROR : positive && cents === 0 ? POSITIVE_ERROR : undefined;
  return (
    <FormField label={label} description={description} error={error}>
      <Input
        inputMode="decimal"
        autoComplete="off"
        leading="R$"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </FormField>
  );
}

function RateField({
  label,
  value,
  unit,
  onChange,
  onUnitChange,
}: {
  label: string;
  value: string;
  unit: RateUnit;
  onChange: (v: string) => void;
  onUnitChange: (u: RateUnit) => void;
}) {
  return (
    <FormField label={label} error={parsePercent(value) === null ? RATE_ERROR : undefined}>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <Input
            inputMode="decimal"
            autoComplete="off"
            trailing="%"
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
            }}
          />
        </div>
        <SegmentedControl label="Período da taxa" options={RATE_UNITS} value={unit} onValueChange={onUnitChange} />
      </div>
    </FormField>
  );
}

function MonthsField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const months = parseMonths(value);
  return (
    <FormField
      label={
        <>
          {label}
          {yearsHint(months) ? <span className="text-muted font-normal"> · {yearsHint(months)}</span> : null}
        </>
      }
      error={months === null ? MONTHS_ERROR : undefined}
    >
      <Input
        inputMode="numeric"
        autoComplete="off"
        trailing="meses"
        className="pr-18"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </FormField>
  );
}

function Stat({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-input bg-canvas border-border flex min-w-0 flex-col gap-0.5 border px-3 py-2.5">
      <dt className="text-muted text-xs">{label}</dt>
      <dd className={cn('font-display tabular font-semibold break-words', strong ? 'text-xl' : 'text-base')}>
        {value}
      </dd>
    </div>
  );
}

function Waiting() {
  return <p className="text-muted text-sm">Ajuste os campos destacados para ver o resultado.</p>;
}

// ------------------------------------------------------------- juros compostos

function CompoundCalculator() {
  const [initial, setInitial] = useState('1.000,00');
  const [monthly, setMonthly] = useState('200,00');
  const [rate, setRate] = useState('0,8');
  const [unit, setUnit] = useState<RateUnit>('month');
  const [months, setMonths] = useState('60');

  const i0 = readMoney(initial);
  const m0 = readMoney(monthly);
  const rp = parsePercent(rate);
  const n = parseMonths(months);
  const result =
    i0 !== null && m0 !== null && rp !== null && n !== null
      ? compoundInterest({ initial: i0, monthly: m0, ratePercent: rp, unit, months: n })
      : null;
  // Taxa e prazo altos dão números sem sentido (e quebram o layout): melhor pedir para reduzir.
  const tooBig = result !== null && result.final > Number.MAX_SAFE_INTEGER;

  return (
    <SectionCard
      title="Juros compostos"
      description="Veja como um valor inicial e aportes todo mês crescem com o tempo. Os aportes entram no fim de cada mês."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <MoneyField label="Aporte inicial" value={initial} onChange={setInitial} />
          <MoneyField label="Aporte mensal" value={monthly} onChange={setMonthly} />
          <RateField label="Taxa de juros" value={rate} unit={unit} onChange={setRate} onUnitChange={setUnit} />
          <MonthsField label="Prazo" value={months} onChange={setMonths} />
        </div>
        <div className="flex min-w-0 flex-col gap-4" aria-live="polite">
          {tooBig ? (
            <p className="text-muted text-sm">O resultado fica grande demais para simular; reduza a taxa ou o prazo.</p>
          ) : result ? (
            <>
              <dl className="grid gap-3 sm:grid-cols-3">
                <Stat label="Valor final" value={formatBRL(result.final)} strong />
                <Stat label="Total aportado" value={formatBRL(result.invested)} />
                <Stat label="Juros ganhos" value={formatBRL(result.interest)} />
              </dl>
              <CompoundChart points={result.points} />
              <p className="text-muted text-sm text-pretty">
                Simulação com taxa constante e sem impostos ou taxas. Na vida real o rendimento varia; use como ordem de
                grandeza, não como promessa.
              </p>
            </>
          ) : (
            <Waiting />
          )}
        </div>
      </div>
    </SectionCard>
  );
}

const monthTick = (m: number, total: number) => (total > 24 ? `${Math.round(m / 12)}a` : `${m}m`);

function CompoundChart({ points }: { points: CompoundPoint[] }) {
  const reduced = useReducedMotionEffective();
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const total = points.length - 1;
  // Marcas por ano em prazos longos; por mês nos curtos
  const step = total > 24 ? 12 : total > 12 ? 3 : 1;
  return (
    <div className="flex flex-col gap-2">
      <ul aria-hidden className="text-muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--brand-500)' }} />
          Valor acumulado
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--info)' }} />
          Total aportado
        </li>
      </ul>
      <div aria-hidden className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: wide ? 8 : -8 }}>
            <XAxis
              dataKey="month"
              type="number"
              domain={[0, total]}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
              allowDecimals={false}
              ticks={Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step)}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              tickFormatter={(m: number) => monthTick(m, total)}
            />
            <YAxis
              hide={!wide}
              width={88}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              tickFormatter={(v: number) => formatBRLCompact(v)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--border-control)' }}
              content={(props: TooltipContentProps) => <CompoundTooltip {...props} />}
            />
            <Area
              type="monotone"
              dataKey="total"
              stroke="var(--brand-500)"
              strokeWidth={2}
              fill="var(--brand-500)"
              fillOpacity={0.14}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
            <Area
              type="monotone"
              dataKey="invested"
              stroke="var(--info)"
              strokeWidth={2}
              fill="var(--info)"
              fillOpacity={0.12}
              isAnimationActive={!reduced}
              animationDuration={400}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">
        Gráfico da evolução: de {formatBRL(points[0]?.total ?? 0)} no início até {formatBRL(points.at(-1)?.total ?? 0)}{' '}
        no fim do prazo.
      </p>
    </div>
  );
}

function CompoundTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as CompoundPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="text-muted">Mês {point.month}</p>
      <p className="tabular">
        Acumulado: <span className="font-medium">{formatBRL(point.total)}</span>
      </p>
      <p className="tabular">
        Aportado: <span className="font-medium">{formatBRL(point.invested)}</span>
      </p>
    </div>
  );
}

// ------------------------------------------------------------- quanto guardar

function GoalCalculator() {
  const [target, setTarget] = useState('10.000,00');
  const [months, setMonths] = useState('24');
  const [saved, setSaved] = useState('');
  const [rate, setRate] = useState('0,8');
  const [unit, setUnit] = useState<RateUnit>('month');

  const t = readMoney(target);
  const n = parseMonths(months);
  const s = readMoney(saved);
  const r = parsePercent(rate);
  const ready = t !== null && t > 0 && n !== null && s !== null && r !== null;

  let body: ReactNode = <Waiting />;
  if (ready) {
    const without = monthlyToReach(t, n, 0, s);
    const withRate = monthlyToReach(t, n, monthlyRateOf(r, unit), s);
    const fromInterest = Math.max(0, t - s - withRate * n);
    body =
      without === 0 ? (
        <p className="text-success-text text-sm font-medium">
          Você já tem o valor do objetivo. Que tal pensar no próximo?
        </p>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Stat label="Por mês, sem rendimento" value={formatBRL(without)} strong />
            <Stat
              label={`Por mês, rendendo ${rate.trim().replace('%', '')}% ${unit === 'month' ? 'a.m.' : 'a.a.'}`}
              value={formatBRL(withRate)}
              strong
            />
          </dl>
          {fromInterest > 0 ? (
            <p className="text-sm text-pretty">
              Com rendimento, os juros fazem cerca de{' '}
              <span className="tabular font-semibold">{formatBRL(fromInterest)}</span> do caminho por você.
            </p>
          ) : null}
        </>
      );
  }

  return (
    <SectionCard
      title="Quanto guardar por mês"
      description="Para chegar a um valor em um prazo, com e sem rendimento. Os aportes entram no fim de cada mês."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField label="Quero juntar" value={target} onChange={setTarget} positive />
        <MonthsField label="Em quanto tempo" value={months} onChange={setMonths} />
        <MoneyField label="Já tenho guardado (opcional)" value={saved} onChange={setSaved} />
        <RateField label="Rendimento esperado" value={rate} unit={unit} onChange={setRate} onUnitChange={setUnit} />
      </div>
      <div className="flex flex-col gap-3" aria-live="polite">
        {body}
      </div>
    </SectionCard>
  );
}

// ------------------------------------------------------------- reserva

const RESERVE_MONTH_OPTIONS = [
  { value: '3', label: '3 meses' },
  { value: '6', label: '6 meses' },
  { value: '12', label: '12 meses' },
] as const;

function ReserveCalculator() {
  const month = usePeriod((s) => s.month);
  // Mesmos 6 meses do motor do Fox: a consulta sai do mesmo cache
  const flow = useCashFlow(month, 6);
  const investments = useInvestments();
  const [typed, setTyped] = useState<string | null>(null);
  const [months, setMonths] = useState<'3' | '6' | '12'>('6');

  const average = flow.data ? averageExpensesFrom(flow.data) : null;
  const expensesText = typed ?? (average !== null && average > 0 ? toInput(average) : '');
  const expenses = readMoney(expensesText);
  const current = investments.data ? reserveAmountOf(investments.data) : null;

  let suggestion: ReactNode = 'Buscando a sua média de gastos…';
  if (flow.isError) suggestion = 'Não deu para buscar sua média agora; digite o valor.';
  else if (average !== null && average > 0) {
    suggestion = (
      <>
        Sua média dos 3 meses antes do mês selecionado:{' '}
        <button
          type="button"
          className="text-brand-text tabular font-medium underline-offset-4 hover:underline"
          onClick={() => {
            setTyped(null);
          }}
        >
          {formatBRL(average)}
        </button>
      </>
    );
  } else if (flow.data) suggestion = 'Ainda não há despesas registradas para sugerir uma média.';

  let body: ReactNode = <Waiting />;
  if (expenses !== null && expenses > 0) {
    const plan = reservePlan(expenses, Number(months), current ?? 0);
    body = (
      <>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Stat label="Reserva ideal" value={formatBRL(plan.target)} strong />
          {current === null ? (
            investments.isError ? null : (
              <Skeleton className="rounded-input h-16" />
            )
          ) : (
            <Stat label="Falta juntar" value={formatBRL(plan.missing)} strong />
          )}
        </dl>
        {current !== null ? (
          <div className="flex flex-col gap-1.5">
            <ProgressBar
              value={plan.progress}
              max={1}
              tone={plan.progress >= 1 ? 'success' : 'info'}
              label="Reserva atual em relação ao alvo"
              valueText={`${formatBRL(current)} de ${formatBRL(plan.target)}`}
            />
            <p className="text-muted text-sm">
              {plan.progress >= 1
                ? 'Sua reserva já cobre esse alvo. Agora é só manter!'
                : current > 0
                  ? `Você já tem ${formatBRL(current)} guardados como reserva (${Math.round(plan.progress * 100)}% do alvo).`
                  : 'Comece com qualquer valor: o importante é criar o hábito.'}
            </p>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <SectionCard
      title="Reserva de emergência"
      description="Despesas do mês × meses de proteção = o tamanho da sua reserva."
    >
      <div className="flex flex-col gap-4">
        <MoneyField
          label="Despesas mensais"
          value={expensesText}
          onChange={setTyped}
          description={suggestion}
          // Enquanto a média carrega o campo fica vazio sem ser erro.
          positive={!flow.isPending || typed !== null}
        />
        <div className="flex flex-col gap-2">
          <span aria-hidden className="text-sm font-medium">
            Meses de proteção
          </span>
          <SegmentedControl
            label="Meses de proteção"
            options={RESERVE_MONTH_OPTIONS}
            value={months}
            onValueChange={setMonths}
          />
        </div>
      </div>
      <div className="flex flex-col gap-3" aria-live="polite">
        {body}
      </div>
    </SectionCard>
  );
}
