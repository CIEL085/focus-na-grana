import {
  addMonthsToMonth,
  dateInMonth,
  differenceInCalendarMonths,
  formatDate,
  monthLabel,
  monthOf,
} from '@/lib/dates';
import { SUGGESTED_COLORS } from '@/features/customize/color';
import type { GoalPace } from '@/lib/goals';
import { formatBRL, parseBRL } from '@/lib/money';
import { ServiceError } from '@/services/errors';
import type { GoalProgress } from '@/services/types';
import type {
  Cents,
  Debt,
  Goal,
  GoalContribution,
  GoalFundingMode,
  GoalKind,
  IsoDate,
  YearMonth,
} from '@/types/entities';
import { goalInputSchema, type GoalInput } from '@/types/schemas';

// ------------------------------------------------------------------ rótulos

export const GOAL_KIND_LABEL: Record<GoalKind, string> = {
  reserve: 'Reserva',
  trip: 'Viagem',
  purchase: 'Compra',
  payoff: 'Quitar dívida',
  investment: 'Investimento',
  custom: 'Livre',
};

export const GOAL_KIND_ICON: Record<GoalKind, string> = {
  reserve: 'ShieldCheck',
  trip: 'Plane',
  purchase: 'ShoppingBag',
  payoff: 'Banknote',
  investment: 'ChartLine',
  custom: 'Star',
};

export const FUNDING_LABEL: Record<GoalFundingMode, string> = {
  manual: 'Aportes manuais',
  monthly: 'Aporte mensal previsto',
  linkedInvestments: 'Vinculada a investimentos',
  linkedDebt: 'Quitar uma dívida',
};

export const FUNDING_HINT: Record<GoalFundingMode, string> = {
  manual: 'Você registra cada valor guardado ("guardei R$ 200 hoje").',
  monthly: 'Um valor fixo por mês, que entra na projeção financeira. Os aportes feitos você registra aqui.',
  linkedInvestments: 'O valor atual dos investimentos escolhidos conta como progresso.',
  linkedDebt: 'O progresso vem das parcelas pagas da dívida escolhida.',
};

/** Status que a tela mostra: o ritmo da meta, ou a decisão da pessoa (pausada/arquivada). */
export type GoalDisplayStatus = GoalPace | 'paused' | 'archived';

export const STATUS_META: Record<
  GoalDisplayStatus,
  { label: string; tone: 'neutral' | 'success' | 'warning' | 'info' }
> = {
  onTrack: { label: 'No ritmo', tone: 'info' },
  ahead: { label: 'Adiantada', tone: 'success' },
  behind: { label: 'Um pouco atrás', tone: 'warning' },
  done: { label: 'Concluída', tone: 'success' },
  paused: { label: 'Pausada', tone: 'neutral' },
  archived: { label: 'Arquivada', tone: 'neutral' },
};

export function displayStatus(p: Pick<GoalProgress, 'goal' | 'pace'>): GoalDisplayStatus {
  if (p.goal.status === 'paused' || p.goal.status === 'archived') return p.goal.status;
  return p.pace;
}

// ------------------------------------------------------------------- filtros

export type GoalFilter = 'all' | GoalDisplayStatus;

export const FILTERS: { value: GoalFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'onTrack', label: 'No ritmo' },
  { value: 'behind', label: 'Um pouco atrás' },
  { value: 'ahead', label: 'Adiantadas' },
  { value: 'done', label: 'Concluídas' },
  { value: 'paused', label: 'Pausadas' },
  { value: 'archived', label: 'Arquivadas' },
];

/** "Todas" deixa as arquivadas de fora (elas têm o próprio filtro). */
export function filterGoals(list: readonly GoalProgress[], filter: GoalFilter): GoalProgress[] {
  if (filter === 'all') return list.filter((p) => p.goal.status !== 'archived');
  return list.filter((p) => displayStatus(p) === filter);
}

export function filterCounts(list: readonly GoalProgress[]): Record<GoalFilter, number> {
  const counts = Object.fromEntries(FILTERS.map((f) => [f.value, 0])) as Record<GoalFilter, number>;
  for (const p of list) {
    counts[displayStatus(p)] += 1;
    if (p.goal.status !== 'archived') counts.all += 1;
  }
  return counts;
}

// ----------------------------------------------------------------- prioridade

/** Move `id` uma posição (`delta` −1 sobe, +1 desce). Fora dos limites devolve a mesma lista. */
export function moveId(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

// ------------------------------------------------------------------- marcos

/** Primeiro marco ainda não alcançado, com o valor que falta para ele. `null` se todos já foram. */
export function nextMilestone(
  milestones: readonly number[],
  current: Cents,
  target: Cents,
): { percent: number; amount: Cents; missing: Cents } | null {
  const sorted = [...milestones].sort((a, b) => a - b);
  for (const percent of sorted) {
    const amount = Math.ceil((target * percent) / 100);
    if (current < amount) return { percent, amount, missing: amount - current };
  }
  return null;
}

/** Texto do Fox para os marcos cruzados por um aporte. */
export function milestoneMessage(name: string, reached: readonly number[], completed: boolean): string | null {
  if (completed) return `Meta ${name} concluída! Que orgulho, você chegou lá.`;
  const top = reached.at(-1);
  return top === undefined ? null : `Bateu ${top}% da meta ${name}!`;
}

/** "25, 50, 75 e 100" → [25, 50, 75, 100]. `null` se algum valor não for um inteiro de 1 a 100. */
export function parseMilestones(text: string): number[] | null {
  const parts = text
    .split(/[,;\s]+|\be\b/)
    .map((p) => p.replace('%', '').trim())
    .filter((p) => p !== '');
  if (parts.length === 0) return null;
  const values: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 1 || n > 100) return null;
    values.push(n);
  }
  return [...new Set(values)].sort((a, b) => a - b);
}

export const DEFAULT_MILESTONES = [25, 50, 75, 100];
const isDefaultMilestones = (m: readonly number[]) =>
  m.length === DEFAULT_MILESTONES.length && m.every((v, i) => v === DEFAULT_MILESTONES[i]);

// ------------------------------------------------------------------- histórico

export interface SeriesPoint {
  date: IsoDate;
  /** Total guardado ao fim do dia. */
  total: Cents;
}

/** Acumulado no tempo: começa no valor inicial (na criação), soma os aportes (um ponto por dia) e vai até hoje. */
export function contributionSeries(
  goal: Pick<Goal, 'createdAt' | 'initialAmount'>,
  contributions: readonly GoalContribution[],
  today?: IsoDate,
): SeriesPoint[] {
  const byDay = new Map<IsoDate, Cents>();
  for (const c of contributions) byDay.set(c.date, (byDay.get(c.date) ?? 0) + c.amount);
  const days = [...byDay.keys()].sort();
  const first = days[0];
  const start = first !== undefined && first < goal.createdAt ? first : goal.createdAt;
  const points: SeriesPoint[] = [{ date: start, total: goal.initialAmount }];
  let total = goal.initialAmount;
  for (const day of days) {
    total += byDay.get(day) ?? 0;
    if (day === start) points[0] = { date: day, total };
    else points.push({ date: day, total });
  }
  const last = points.at(-1);
  if (today !== undefined && last !== undefined && last.date < today) points.push({ date: today, total });
  return points;
}

/** Soma e quantidade dos aportes de um mês. */
export function monthTotals(contributions: readonly GoalContribution[], month: YearMonth) {
  const inMonth = contributions.filter((c) => monthOf(c.date) === month);
  return { total: inMonth.reduce((s, c) => s + c.amount, 0), count: inMonth.length };
}

// ------------------------------------------------------------------- projeção

/**
 * Quanto a meta anda por mês hoje: o aporte previsto (mensal), a média guardada desde a criação (manual)
 * ou a parcela da dívida (quitar dívida). Investimentos não têm histórico guardado: `null`.
 */
export function currentMonthlyPace(
  goal: Pick<Goal, 'fundingMode' | 'createdAt' | 'initialAmount' | 'monthlyContribution'>,
  current: Cents,
  today: IsoDate,
  debt?: Pick<Debt, 'installmentAmount'>,
): Cents | null {
  switch (goal.fundingMode) {
    case 'monthly':
      return goal.monthlyContribution ?? null;
    case 'manual': {
      const saved = current - goal.initialAmount;
      if (saved <= 0) return null;
      const months = Math.max(1, differenceInCalendarMonths(monthOf(today), monthOf(goal.createdAt)));
      return Math.round(saved / months);
    }
    case 'linkedDebt':
      return debt ? debt.installmentAmount : null;
    case 'linkedInvestments':
      return null;
  }
}

export type GoalEstimate =
  { kind: 'done' } | { kind: 'unknown' } | { kind: 'month'; month: YearMonth; months: number; onTime: boolean };

/** Mais de 50 anos no ritmo atual não é uma previsão útil. */
const MAX_ESTIMATE_MONTHS = 600;

/**
 * O ritmo já conta no mês atual? Meta mensal sem aporte registrado neste mês (como na Projeção) e meta de
 * dívida cuja parcela do mês ainda vai vencer (mesmo dia de vencimento de `nextDueDate`). Nos demais casos
 * o próximo passo cai no mês que vem.
 */
export function paceCountsThisMonth(
  goal: Pick<Goal, 'fundingMode'>,
  lastContributionDate: IsoDate | undefined,
  today: IsoDate,
  debt?: Pick<Debt, 'dueDay'>,
): boolean {
  const month = monthOf(today);
  if (goal.fundingMode === 'monthly')
    return lastContributionDate === undefined || monthOf(lastContributionDate) !== month;
  if (goal.fundingMode === 'linkedDebt') return debt !== undefined && dateInMonth(month, debt.dueDay) >= today;
  return false;
}

/**
 * Mês em que a meta fecha mantendo `pace` por mês. `fromMonth` é o último mês já contado: por padrão o de hoje
 * (o primeiro passo cai no mês que vem); use o mês anterior quando o passo deste mês ainda vai acontecer.
 */
export function estimateCompletion(
  current: Cents,
  target: Cents,
  pace: Cents | null,
  deadline: IsoDate,
  today: IsoDate,
  fromMonth: YearMonth = monthOf(today),
): GoalEstimate {
  if (current >= target) return { kind: 'done' };
  if (pace === null || pace <= 0) return { kind: 'unknown' };
  const months = Math.ceil((target - current) / pace);
  if (months > MAX_ESTIMATE_MONTHS) return { kind: 'unknown' };
  const month = addMonthsToMonth(fromMonth, months);
  return { kind: 'month', month, months, onTime: month <= monthOf(deadline) };
}

export function estimateText(estimate: GoalEstimate, fundingMode: GoalFundingMode): string {
  switch (estimate.kind) {
    case 'done':
      // Só a vinculada a investimentos continua subindo; as outras não recebem mais aportes.
      return fundingMode === 'linkedInvestments'
        ? 'Meta alcançada. Cada real a mais agora é bônus!'
        : 'Meta alcançada. Que tal levar o mesmo valor por mês para a próxima meta?';
    case 'unknown':
      return fundingMode === 'linkedInvestments'
        ? 'O progresso acompanha o valor dos investimentos vinculados. Atualize os valores em Investimentos para ver a meta andar.'
        : fundingMode === 'linkedDebt'
          ? 'O progresso acompanha as parcelas pagas da dívida vinculada.'
          : 'Ainda não dá para prever: registre alguns aportes e eu calculo quando você chega lá.';
    case 'month': {
      const when = monthLabel(estimate.month);
      return estimate.onTime
        ? `No ritmo atual, você bate a meta em ${when}, dentro do prazo.`
        : `No ritmo atual, você bate a meta em ${when}, depois do prazo. Um pouquinho a mais por mês já aproxima essa data.`;
    }
  }
}

// ------------------------------------------------------------------- capa

export const COVER_KINDS: readonly GoalKind[] = ['reserve', 'trip', 'purchase', 'payoff', 'investment', 'custom'];

/** Capa escolhida (`Goal.cover` = um tipo ou 'gradient'); vazia ou desconhecida = a imagem do tipo da meta. */
export function coverKey(goal: Pick<Goal, 'cover' | 'kind'>): GoalKind | 'gradient' {
  const cover = goal.cover;
  if (cover === 'gradient') return 'gradient';
  return COVER_KINDS.find((k) => k === cover) ?? goal.kind;
}

// --------------------------------------------------------------- formulário

export interface GoalFormValues {
  name: string;
  kind: GoalKind;
  /** Reais em texto pt-BR. */
  targetAmount: string;
  initialAmount: string;
  deadline: string;
  description: string;
  icon: string;
  color: string;
  /** '' = imagem do tipo; um tipo; ou 'gradient'. */
  cover: string;
  fundingMode: GoalFundingMode;
  monthlyContribution: string;
  linkedInvestmentIds: string[];
  linkedDebtId: string;
  milestonesMode: 'default' | 'custom';
  milestonesText: string;
}

export type GoalFormErrors = Partial<Record<keyof GoalFormValues, string>>;

const reaisText = (cents: Cents) => formatBRL(cents).replace('R$', '').trim();

export function emptyGoalForm(today: IsoDate): GoalFormValues {
  return {
    name: '',
    kind: 'custom',
    targetAmount: '',
    initialAmount: '',
    deadline: dateInMonth(addMonthsToMonth(monthOf(today), 12), Number(today.slice(8, 10))),
    description: '',
    icon: GOAL_KIND_ICON.custom,
    color: SUGGESTED_COLORS[0],
    cover: '',
    fundingMode: 'manual',
    monthlyContribution: '',
    linkedInvestmentIds: [],
    linkedDebtId: '',
    milestonesMode: 'default',
    milestonesText: DEFAULT_MILESTONES.join(', '),
  };
}

export function goalToFormValues(goal: Goal): GoalFormValues {
  const custom = !isDefaultMilestones(goal.milestones);
  // Na vinculada, initialAmount é o ponto de partida do status (não é "já tenho guardado").
  const linked = goal.fundingMode === 'linkedInvestments' || goal.fundingMode === 'linkedDebt';
  return {
    name: goal.name,
    kind: goal.kind,
    targetAmount: reaisText(goal.targetAmount),
    initialAmount: goal.initialAmount > 0 && !linked ? reaisText(goal.initialAmount) : '',
    deadline: goal.deadline,
    description: goal.description,
    icon: goal.icon,
    color: goal.color,
    cover: goal.cover ?? '',
    fundingMode: goal.fundingMode,
    monthlyContribution: goal.monthlyContribution !== undefined ? reaisText(goal.monthlyContribution) : '',
    linkedInvestmentIds: goal.linkedInvestmentIds ?? [],
    linkedDebtId: goal.linkedDebtId ?? '',
    milestonesMode: custom ? 'custom' : 'default',
    milestonesText: goal.milestones.join(', '),
  };
}

/**
 * Valida o formulário. `minDeadline`: hoje para meta nova, a criação para edição.
 * Metas vinculadas não usam valor inicial; a de dívida tira o alvo da própria dívida (o serviço recalcula).
 */
export function validateGoalForm(
  values: GoalFormValues,
  minDeadline: IsoDate,
): { ok: true; input: GoalInput } | { ok: false; errors: GoalFormErrors } {
  const errors: GoalFormErrors = {};
  const linked = values.fundingMode === 'linkedInvestments' || values.fundingMode === 'linkedDebt';

  const target = values.fundingMode === 'linkedDebt' ? 0 : parseBRL(values.targetAmount);
  if (target === null || (values.fundingMode !== 'linkedDebt' && target <= 0)) {
    errors.targetAmount = 'Informe quanto quer juntar, ex.: 5.000,00.';
  }
  const initial = linked || values.initialAmount.trim() === '' ? 0 : parseBRL(values.initialAmount);
  if (initial === null || initial < 0) errors.initialAmount = 'Informe o valor que já tem guardado, ex.: 200,00.';

  let monthly: Cents | undefined;
  if (values.fundingMode === 'monthly') {
    const parsed = parseBRL(values.monthlyContribution);
    if (parsed === null || parsed <= 0) errors.monthlyContribution = 'Informe quanto vai guardar por mês.';
    else monthly = parsed;
  }

  if (values.deadline === '') errors.deadline = 'Escolha a data do prazo.';
  else if (values.deadline < minDeadline)
    errors.deadline = `O prazo precisa ser a partir de ${formatDate(minDeadline)}.`;

  let milestones = DEFAULT_MILESTONES;
  if (values.milestonesMode === 'custom') {
    const parsed = parseMilestones(values.milestonesText);
    if (parsed === null) errors.milestonesText = 'Use números de 1 a 100 separados por vírgula, ex.: 10, 50, 100.';
    else milestones = parsed;
  }

  const input: GoalInput = {
    name: values.name,
    kind: values.kind,
    targetAmount: target ?? 0,
    // Vinculada: undefined para a edição não apagar o ponto de partida que o serviço grava.
    initialAmount: linked ? undefined : (initial ?? 0),
    deadline: values.deadline,
    // Texto vazio (e não undefined) para a edição conseguir limpar: o patch ignora undefined.
    description: values.description.trim(),
    icon: values.icon,
    color: values.color,
    cover: values.cover,
    fundingMode: values.fundingMode,
    monthlyContribution: monthly,
    linkedInvestmentIds: values.fundingMode === 'linkedInvestments' ? values.linkedInvestmentIds : undefined,
    linkedDebtId: values.fundingMode === 'linkedDebt' && values.linkedDebtId !== '' ? values.linkedDebtId : undefined,
    milestones,
  };
  const parsed = goalInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof GoalFormValues | undefined;
      if (key !== undefined && key in values && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input };
}

export const messageOf = (error: unknown) =>
  error instanceof ServiceError ? error.message : 'Não deu para salvar agora. Tente de novo em instantes.';
