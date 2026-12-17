/**
 * Motor de reações do Fox (PLANEJAMENTO §5.3), em lógica pura: os sinais vêm dos dados (o hook
 * `useMascotEngine` monta) e daqui saem o estado base e as frases sobre a situação real.
 *
 * Prioridade: alert > worried > sad > celebrate > proud > happy > idle
 * - conta atrasada, fatura vencida, saldo projetado < 0 ou carteira que não cobre as despesas a pagar → alert
 * - cartão acima de 70% do limite, categoria acima de 120% da média ou meta atrasada → worried
 * - mês anterior fechado no negativo → sad
 * - meta concluída há pouco (último aporte nos últimos 7 dias) ou reserva de 6+ meses → celebrate
 * - investimento novo (últimos 7 dias, sem contar data futura) → proud
 * - saldo do mês positivo → happy
 */
import { emergencyReserveMonths, type LeftoverStatus } from '@/lib/balances';
import { addDaysISO, addMonthsToMonth, financialMonthOf, getAppCalendar, monthLabel } from '@/lib/dates';
import type { GoalPace } from '@/lib/goals';
import { formatBRL } from '@/lib/money';
import type { UpcomingBill } from '@/lib/projection';
import type { CardUsage, CashFlowPoint, CategorySpending, GoalProgress, MonthOverview } from '@/services/types';
import type { Cents, Investment, IsoDate, MascotState, YearMonth } from '@/types/entities';

export const CARD_WORRY_RATIO = 0.7;
export const CATEGORY_WORRY_RATIO = 1.2;
/** Abaixo disso a média de uma categoria é pequena demais para preocupar. */
export const CATEGORY_MIN_AVERAGE: Cents = 5_000;
export const INVOICE_SOON_DAYS = 3;
/** Por quantos dias depois do aporte que a concluiu a meta ainda é comemorada. */
export const GOAL_CELEBRATION_DAYS = 7;

export interface FoxSignals {
  month: YearMonth;
  isCurrentMonth: boolean;
  /** Contas atrasadas hoje (fora do crédito, mesma definição do resumo do mês e da tela de Fixas). */
  overdue: { count: number; amount: Cents };
  /** Faturas de cartão vencidas e não pagas. */
  overdueInvoices: readonly { cardName: string; amount: Cents }[];
  /** Primeiro mês com saldo projetado negativo. */
  firstNegativeMonth: YearMonth | null;
  /** Sobra prevista do mês (`null` em mês passado: não há o que prever). */
  leftover: Cents | null;
  leftoverStatus: LeftoverStatus | null;
  /** Receitas − despesas do mês. */
  monthBalance: Cents;
  previousMonthBalance: Cents | null;
  cards: readonly { name: string; usedRatio: number }[];
  categoriesAboveAverage: readonly { name: string; total: Cents; average: Cents }[];
  /** Metas ativas ainda não concluídas, por prioridade. */
  goals: readonly { name: string; pace: GoalPace; remaining: Cents; monthlyNeeded: Cents; deadlinePassed?: boolean }[];
  completedGoal: string | null;
  newInvestment: string | null;
  invoiceDueSoon: { cardName: string; amount: Cents; daysUntil: number } | null;
  reserveMonths: number | null;
}

/** Categorias do último mês acima de 120% da média dos 3 meses anteriores (`totals` do mais antigo ao mais novo). */
export function categoriesAboveAverage(
  categories: readonly { name: string; totals: readonly Cents[] }[],
): FoxSignals['categoriesAboveAverage'] {
  const result: { name: string; total: Cents; average: Cents }[] = [];
  for (const c of categories) {
    const total = c.totals.at(-1) ?? 0;
    const previous = c.totals.slice(-4, -1);
    if (previous.length < 3) continue;
    const average = Math.round(previous.reduce((sum, v) => sum + v, 0) / previous.length);
    if (average >= CATEGORY_MIN_AVERAGE && total > average * CATEGORY_WORRY_RATIO) {
      result.push({ name: c.name, total, average });
    }
  }
  return result.sort((a, b) => b.total / b.average - a.total / a.average);
}

const cardsAtRisk = (s: FoxSignals) =>
  s.cards.filter((c) => c.usedRatio > CARD_WORRY_RATIO).sort((a, b) => b.usedRatio - a.usedRatio);

/** O que o motor lê dos serviços. */
export interface FoxEngineData {
  today: IsoDate;
  /** Mês selecionado. */
  month: YearMonth;
  overview: Pick<MonthOverview, 'leftover' | 'leftoverStatus' | 'balance'>;
  /** Fluxo dos meses que terminam em `month` (o penúltimo é o mês anterior). */
  cashFlow: readonly Pick<CashFlowPoint, 'month' | 'balance' | 'expenses'>[];
  bills: readonly UpcomingBill[];
  firstNegativeMonth: YearMonth | null;
  cards: readonly CardUsage[];
  /** `totals` alinhados com `cashFlow` (mesmos meses). */
  categories: readonly CategorySpending[];
  goals: readonly GoalProgress[];
  investments: readonly Investment[];
}

/** Reserva em meses: média das despesas dos 3 meses antes do último do fluxo (o último pode estar no meio). */
export function reserveMonthsFrom(
  cashFlow: FoxEngineData['cashFlow'],
  investments: FoxEngineData['investments'],
): number | null {
  const previous = cashFlow.slice(-4, -1);
  if (previous.length === 0) return null;
  const avg = Math.round(previous.reduce((sum, p) => sum + p.expenses, 0) / previous.length);
  return emergencyReserveMonths(investments, avg);
}

export function buildFoxSignals(d: FoxEngineData): FoxSignals {
  const overdue = d.bills.filter((b) => b.status === 'overdue' && b.kind === 'bill');
  const invoice = d.bills.find(
    (b) => b.kind === 'invoice' && b.status !== 'overdue' && b.daysUntil <= INVOICE_SOON_DAYS,
  );
  const cardName = (id: string | undefined) => d.cards.find((c) => c.card.id === id)?.card.nickname ?? 'cartão';
  const previous = d.cashFlow.find((p) => p.month === addMonthsToMonth(d.month, -1));
  const recent = addDaysISO(d.today, -7);
  const newest = [...d.investments]
    .filter((i) => i.date >= recent && i.date <= d.today)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const active = d.goals.filter((g) => g.goal.status === 'active' && g.pace !== 'done');
  // shortcut: sem aporte registrado (metas vinculadas) não há data de conclusão, então não comemora aqui.
  const celebrateFrom = addDaysISO(d.today, -GOAL_CELEBRATION_DAYS);
  const completed = d.goals.find(
    (g) =>
      g.pace === 'done' &&
      g.goal.status !== 'archived' &&
      g.lastContributionDate !== undefined &&
      g.lastContributionDate >= celebrateFrom &&
      g.lastContributionDate <= d.today,
  );

  return {
    month: d.month,
    isCurrentMonth: d.month === financialMonthOf(d.today, getAppCalendar().monthStartDay),
    overdue: { count: overdue.length, amount: overdue.reduce((sum, b) => sum + b.amount, 0) },
    overdueInvoices: d.bills
      .filter((b) => b.status === 'overdue' && b.kind === 'invoice')
      .map((b) => ({ cardName: cardName(b.cardId), amount: b.amount })),
    firstNegativeMonth: d.firstNegativeMonth,
    leftover: d.overview.leftover,
    leftoverStatus: d.overview.leftoverStatus,
    monthBalance: d.overview.balance,
    previousMonthBalance: previous?.balance ?? null,
    cards: d.cards.map((c) => ({ name: c.card.nickname, usedRatio: c.usedRatio })),
    categoriesAboveAverage: categoriesAboveAverage(d.categories),
    goals: active.map((g) => ({
      name: g.goal.name,
      pace: g.pace,
      remaining: Math.max(0, g.target - g.current),
      monthlyNeeded: g.monthlyNeeded,
      deadlinePassed: g.goal.deadline < d.today,
    })),
    completedGoal: completed?.goal.name ?? null,
    newInvestment: newest?.name ?? null,
    invoiceDueSoon: invoice
      ? { cardName: cardName(invoice.cardId), amount: invoice.amount, daysUntil: invoice.daysUntil }
      : null,
    reserveMonths: reserveMonthsFrom(d.cashFlow, d.investments),
  };
}

/** Marcos já batidos e se a meta estava concluída, por id, para comparar com a próxima carga. */
export type GoalMilestoneSnapshot = ReadonlyMap<string, { reached: readonly number[]; done: boolean }>;

export const goalMilestoneSnapshot = (goals: readonly GoalProgress[]): GoalMilestoneSnapshot =>
  new Map(goals.map((g) => [g.goal.id, { reached: g.milestonesReached, done: g.pace === 'done' }]));

/**
 * Marcos novos e conclusões das metas vinculadas (dívida ou investimentos) desde a carga anterior (§4.7.1).
 * Manual e mensal ficam de fora: o diálogo de aporte já reage. Meta que não existia antes (importação, restaurar)
 * não comemora; `before === null` é a primeira carga.
 */
export function linkedGoalAchievements(
  before: GoalMilestoneSnapshot | null,
  goals: readonly GoalProgress[],
): { name: string; reached: number[]; completed: boolean }[] {
  if (!before) return [];
  const result: { name: string; reached: number[]; completed: boolean }[] = [];
  for (const g of goals) {
    if (g.goal.fundingMode !== 'linkedDebt' && g.goal.fundingMode !== 'linkedInvestments') continue;
    if (g.goal.status === 'archived') continue;
    const prev = before.get(g.goal.id);
    if (!prev) continue;
    const reached = g.milestonesReached.filter((m) => !prev.reached.includes(m));
    const completed = g.pace === 'done' && !prev.done;
    if (reached.length > 0 || completed) result.push({ name: g.goal.name, reached, completed });
  }
  return result;
}

export function deriveFoxState(s: FoxSignals): MascotState {
  if (s.overdue.count > 0 || s.overdueInvoices.length > 0 || s.firstNegativeMonth !== null || (s.leftover ?? 0) < 0) {
    return 'alert';
  }
  if (cardsAtRisk(s).length > 0 || s.categoriesAboveAverage.length > 0 || s.goals.some((g) => g.pace === 'behind')) {
    return 'worried';
  }
  if (s.previousMonthBalance !== null && s.previousMonthBalance < 0) return 'sad';
  if (s.completedGoal !== null || (s.reserveMonths ?? 0) >= 6) return 'celebrate';
  if (s.newInvestment !== null) return 'proud';
  if (s.monthBalance > 0) return 'happy';
  return 'idle';
}

const MAX_TIPS = 8;
const reserveFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function dueText(days: number): string {
  if (days <= 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  return `vence em ${days} dias`;
}

/**
 * Frases sobre a situação real, da mais importante para a menos (mesma ordem de prioridade dos estados).
 * Tom amigo, nunca julgador. Valores já formatados em reais.
 */
export function foxSituationTips(s: FoxSignals): string[] {
  const tips: string[] = [];
  const ofMonth = s.isCurrentMonth ? 'do mês' : `de ${monthLabel(s.month)}`;

  if (s.overdue.count === 1) {
    tips.push(`Tem uma conta atrasada de ${formatBRL(s.overdue.amount)}. Quanto antes resolver, mais leve fica.`);
  } else if (s.overdue.count > 1) {
    tips.push(
      `Tem ${s.overdue.count} contas atrasadas somando ${formatBRL(s.overdue.amount)}. Bora resolver uma de cada vez?`,
    );
  }
  for (const invoice of s.overdueInvoices) {
    tips.push(`A fatura do ${invoice.cardName} venceu: ${formatBRL(invoice.amount)}.`);
  }
  if (s.leftover !== null && s.leftover < 0) {
    tips.push(`Faltam ${formatBRL(-s.leftover)} para fechar as contas ${ofMonth}. Vamos ver juntos o que reorganizar?`);
  }
  if (s.firstNegativeMonth !== null) {
    tips.push(`Pela projeção, o saldo fica negativo em ${monthLabel(s.firstNegativeMonth)}. Dá tempo de ajustar!`);
  }
  if (s.invoiceDueSoon) {
    const { cardName, amount, daysUntil } = s.invoiceDueSoon;
    tips.push(`A fatura do ${cardName} ${dueText(daysUntil)}: ${formatBRL(amount)}.`);
  }
  if (s.leftover !== null && s.leftoverStatus === 'yellow') {
    tips.push(
      s.isCurrentMonth
        ? `Hoje estamos apertados: sobram ${formatBRL(s.leftover)} até o fim do mês.`
        : `As contas ${ofMonth} ficam apertadas: sobram ${formatBRL(s.leftover)}.`,
    );
  } else if (s.leftover !== null && s.leftoverStatus === 'green') {
    tips.push(`Sua carteira cobre as contas ${ofMonth} com folga de ${formatBRL(s.leftover)}.`);
  }
  for (const card of cardsAtRisk(s).slice(0, 2)) {
    tips.push(`Você já usou ${Math.round(card.usedRatio * 100)}% do limite do ${card.name}.`);
  }
  for (const c of s.categoriesAboveAverage.slice(0, 2)) {
    tips.push(
      `${c.name} está em ${formatBRL(c.total)}, acima da média de ${formatBRL(c.average)}. Sem drama: dá para ajustar com calma.`,
    );
  }
  const behind = s.goals.find((g) => g.pace === 'behind');
  if (behind) {
    tips.push(
      behind.deadlinePassed
        ? `O prazo da meta ${behind.name} passou e faltam ${formatBRL(behind.remaining)}. Que tal escolher uma data nova?`
        : `A meta ${behind.name} ficou um pouco para trás: guardando ${formatBRL(behind.monthlyNeeded)} por mês você ainda chega no prazo.`,
    );
  }
  if (s.previousMonthBalance !== null && s.previousMonthBalance < 0) {
    tips.push(`O mês passado fechou ${formatBRL(-s.previousMonthBalance)} no vermelho. Este é uma página nova!`);
  }
  if (s.completedGoal !== null) tips.push(`Meta ${s.completedGoal} concluída! Isso merece confete.`);
  if (s.newInvestment !== null) tips.push(`Investimento novo na área: ${s.newInvestment}. Seu eu do futuro agradece!`);
  const next = s.goals.find((g) => g.pace !== 'behind');
  if (next) tips.push(`Bora! Faltam ${formatBRL(next.remaining)} para a meta ${next.name}.`);
  if (s.reserveMonths !== null && s.reserveMonths > 0) {
    const label = reserveFormat.format(s.reserveMonths);
    tips.push(`Sua reserva de emergência cobre ${label} ${label === '1' ? 'mês' : 'meses'} de despesas.`);
  }
  if (s.monthBalance > 0) tips.push(`O saldo ${ofMonth} está no azul: ${formatBRL(s.monthBalance)}.`);

  return tips.slice(0, MAX_TIPS);
}
