/** Lógica pura do Dashboard (§4.1): textos, filtros por categoria e insumos do score. */
import { reserveMonthsFrom } from '@/components/mascot/engine';
import type { LeftoverStatus } from '@/lib/balances';
import { monthLabelShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { UpcomingBill } from '@/lib/projection';
import type { ScoreInput } from '@/lib/score';
import type {
  CardUsage,
  CashFlowPoint,
  CategorySpending,
  CategorySpendingReport,
  GoalProgress,
  MonthOverview,
} from '@/services/types';
import type { Cents, Investment } from '@/types/entities';

export const LEFTOVER_META: Record<
  LeftoverStatus,
  { tone: 'success' | 'warning' | 'danger'; label: string; text: string; bar: string }
> = {
  green: { tone: 'success', label: 'Com folga', text: 'text-success-text', bar: 'bg-success' },
  yellow: { tone: 'warning', label: 'Apertado', text: 'text-warning-text', bar: 'bg-warning' },
  red: { tone: 'danger', label: 'Falta dinheiro', text: 'text-danger-text', bar: 'bg-danger' },
};

/** Frase do Fox no painel Carteira × Despesas. Sem sobra prevista (mês passado), fala do saldo realizado. */
export function walletPhrase(leftover: Cents | null, monthBalance: Cents): string {
  if (leftover === null) {
    return monthBalance >= 0
      ? `Aqui não há sobra a prever: o saldo do mês (receitas menos despesas) é de ${formatBRL(monthBalance)}.`
      : `As despesas do mês passaram as receitas em ${formatBRL(-monthBalance)}.`;
  }
  return leftover >= 0
    ? `Sua carteira cobre suas contas do mês com folga de ${formatBRL(leftover)}.`
    : `Faltam ${formatBRL(-leftover)} para fechar o mês. Bora olhar juntos o que dá para ajustar?`;
}

/** Largura (0 a 1) de cada barra da comparação carteira × despesas a pagar, relativa à maior. */
export function comparisonRatios(wallet: Cents, toPay: Cents): { wallet: number; toPay: number } {
  const max = Math.max(wallet, toPay, 0);
  if (max === 0) return { wallet: 0, toPay: 0 };
  return { wallet: Math.max(wallet, 0) / max, toPay: Math.max(toPay, 0) / max };
}

/** Categorias com despesa no mês (o último do relatório), para a rosca. */
export function donutSlices(report: CategorySpendingReport): (CategorySpending & { total: Cents })[] {
  return report.categories
    .map((c) => ({ ...c, total: c.totals.at(-1) ?? 0 }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
}

export interface FlowRow {
  month: string;
  label: string;
  income: Cents;
  expenses: Cents;
  balance: Cents;
}

/** Linhas do gráfico de fluxo. Com categoria filtrada, as despesas são só as dela e não há receitas/saldo. */
export function flowRows(points: readonly CashFlowPoint[], filtered: CategorySpending | null): FlowRow[] {
  return points.map((p, i) => {
    const expenses = filtered ? (filtered.totals[i] ?? 0) : p.expenses;
    return {
      month: p.month,
      label: monthLabelShort(p.month),
      income: filtered ? 0 : p.income,
      expenses,
      balance: filtered ? 0 : p.balance,
    };
  });
}

/** Resumo em texto do fluxo (para leitores de tela e para quem não lê o gráfico). */
export function flowSummary(rows: readonly FlowRow[], categoryName: string | null): string {
  if (rows.length === 0) return 'Sem dados no período.';
  const avg = (pick: (r: FlowRow) => Cents) => Math.round(rows.reduce((s, r) => s + pick(r), 0) / rows.length);
  if (categoryName !== null) {
    const peak = rows.reduce((a, b) => (b.expenses > a.expenses ? b : a));
    return `${categoryName}: média de ${formatBRL(avg((r) => r.expenses))} por mês; o maior foi ${peak.label} (${formatBRL(peak.expenses)}).`;
  }
  const positive = rows.filter((r) => r.balance >= 0).length;
  return `Em ${rows.length} meses, receitas médias de ${formatBRL(avg((r) => r.income))} e despesas médias de ${formatBRL(
    avg((r) => r.expenses),
  )}. ${positive} de ${rows.length} meses fecharam no azul.`;
}

/** Filtro ativo: só vale se a categoria existe no relatório do período (se sumiu, não há chip nem filtro). */
export function activeCategory(
  report: CategorySpendingReport | undefined,
  categoryId: string | null,
): CategorySpending | null {
  return report?.categories.find((c) => c.categoryId === categoryId) ?? null;
}

/** Vencimentos filtrados por categoria (faturas misturam categorias, então saem do filtro). */
export function filterBills(bills: readonly UpcomingBill[], categoryId: string | null): UpcomingBill[] {
  return categoryId === null ? [...bills] : bills.filter((b) => b.categoryId === categoryId);
}

/** As 3 metas ativas de maior prioridade (o serviço já devolve por prioridade). */
export function priorityGoals(goals: readonly GoalProgress[], count = 3): GoalProgress[] {
  return goals.filter((g) => g.goal.status === 'active').slice(0, count);
}

export function scoreInputFrom(d: {
  overview: Pick<MonthOverview, 'income' | 'balance' | 'leftover'>;
  cards: readonly CardUsage[];
  cashFlow: readonly Pick<CashFlowPoint, 'expenses' | 'month' | 'balance'>[];
  investments: readonly Investment[];
  goals: readonly GoalProgress[];
  bills: readonly UpcomingBill[];
}): ScoreInput {
  return {
    monthIncome: d.overview.income.total,
    monthBalance: d.overview.balance,
    cardsUsed: d.cards.reduce((s, c) => s + Math.max(c.used, 0), 0),
    cardsLimit: d.cards.reduce((s, c) => s + c.card.limit, 0),
    reserveMonths: reserveMonthsFrom(d.cashFlow, d.investments),
    // Contas atrasadas como no resumo do mês e em Fixas (fora do crédito); fatura vencida conta à parte.
    overdueCount: d.bills.filter((b) => b.status === 'overdue' && b.kind === 'bill').length,
    overdueInvoices: d.bills.filter((b) => b.status === 'overdue' && b.kind === 'invoice').length,
    monthLeftover: d.overview.leftover,
    goalPaces: d.goals.filter((g) => g.goal.status === 'active').map((g) => g.pace),
  };
}
