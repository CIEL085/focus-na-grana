/** Lógica pura de Investimentos (§4.7): rótulos, carteira por tipo, evolução, rentabilidade, reserva e formulário. */
import { formatBRL, parseBRL } from '@/lib/money';
import type { Cents, Investment, InvestmentType, IsoDate, Liquidity, YieldIndex } from '@/types/entities';
import { investmentInputSchema, type InvestmentInput } from '@/types/schemas';

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  emergency_reserve: 'Reserva de emergência',
  cdb: 'CDB',
  treasury: 'Tesouro',
  lci_lca: 'LCI/LCA',
  stocks: 'Ações',
  reits: 'FIIs',
  crypto: 'Cripto',
  pension: 'Previdência',
  other: 'Outros',
};

/** Cor de cada tipo no gráfico: só tokens (misturas de tokens para ter 9 tons distintos). */
export const INVESTMENT_TYPE_COLOR: Record<InvestmentType, string> = {
  emergency_reserve: 'var(--success)',
  cdb: 'var(--info)',
  treasury: 'var(--brand-500)',
  lci_lca: 'var(--warning)',
  stocks: 'var(--brand-200)',
  reits: 'color-mix(in oklab, var(--info) 55%, var(--text-primary))',
  crypto: 'color-mix(in oklab, var(--success) 50%, var(--info))',
  pension: 'color-mix(in oklab, var(--brand-500) 50%, var(--danger))',
  other: 'var(--text-muted)',
};

export const YIELD_INDEX_LABEL: Record<YieldIndex, string> = { cdi: 'CDI', selic: 'Selic' };

/** "100% do CDI", "110,5% da Selic" (rótulo do cartão do investimento). */
export function yieldLabel(i: Pick<Investment, 'yieldIndex' | 'yieldRate'>): string | null {
  if (i.yieldIndex === undefined || i.yieldRate === undefined) return null;
  const rate = i.yieldRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return `${rate}% ${i.yieldIndex === 'cdi' ? 'do CDI' : 'da Selic'}`;
}

export const LIQUIDITY_LABEL: Record<Liquidity, string> = {
  daily: 'Diária',
  d1: 'D+1',
  d2: 'D+2',
  d30: 'D+30',
  at_maturity: 'No vencimento',
};

export interface Totals {
  invested: Cents;
  current: Cents;
  gain: Cents;
  /** Rendimento em fração (0,05 = 5%); `null` sem valor aplicado. */
  gainRatio: number | null;
}

export function returnOf(invested: Cents, current: Cents): Totals {
  return {
    invested,
    current,
    gain: current - invested,
    gainRatio: invested > 0 ? (current - invested) / invested : null,
  };
}

export function portfolioTotals(investments: readonly Investment[]): Totals {
  const invested = investments.reduce((s, i) => s + i.investedAmount, 0);
  const current = investments.reduce((s, i) => s + i.currentAmount, 0);
  return returnOf(invested, current);
}

const percentFormat = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/** "+5,3%", "−2,0%", "0,0%" ou "—" sem valor aplicado. */
export function formatPercent(ratio: number | null): string {
  return ratio === null ? '—' : percentFormat.format(ratio).replace('-', '−');
}

export interface TypeSlice {
  type: InvestmentType;
  label: string;
  color: string;
  total: Cents;
  share: number;
}

/** Distribuição da carteira por tipo, pelo valor atual, do maior para o menor. */
export function allocationByType(investments: readonly Investment[]): TypeSlice[] {
  const sums = new Map<InvestmentType, Cents>();
  for (const i of investments) sums.set(i.type, (sums.get(i.type) ?? 0) + i.currentAmount);
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  return [...sums]
    .filter(([, sum]) => sum > 0)
    .map(([type, sum]) => ({
      type,
      label: INVESTMENT_TYPE_LABEL[type],
      color: INVESTMENT_TYPE_COLOR[type],
      total: sum,
      share: total > 0 ? sum / total : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export interface EvolutionPoint {
  date: IsoDate;
  /** Total aplicado acumulado até a data. */
  invested: Cents;
  /** Valor atual: só no último ponto aplicado e em hoje (não há histórico de cotações). */
  current?: Cents | undefined;
}

/**
 * Evolução honesta sem histórico: o aplicado acumulado na data de cada aplicação e, em `today`, o valor atual.
 * A linha do valor atual liga o último aporte a hoje; não inventa o caminho entre eles.
 */
export function evolutionSeries(investments: readonly Investment[], today: IsoDate): EvolutionPoint[] {
  const byDate = new Map<IsoDate, Cents>();
  for (const i of investments) {
    const date = i.date > today ? today : i.date;
    byDate.set(date, (byDate.get(date) ?? 0) + i.investedAmount);
  }
  const points: EvolutionPoint[] = [];
  let invested = 0;
  for (const [date, amount] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    invested += amount;
    points.push({ date, invested });
  }
  const last = points.at(-1);
  if (!last) return [];
  const current = investments.reduce((s, i) => s + i.currentAmount, 0);
  if (last.date === today) {
    last.current = current;
    return points;
  }
  last.current = last.invested;
  points.push({ date: today, invested, current });
  return points;
}

// -------------------------------------------------------------- reserva de emergência

/** Alvo comum de reserva (meses de despesas). */
export const RESERVE_TARGET_MONTHS = 6;

const monthsFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function reserveMonthsLabel(months: number): string {
  const label = monthsFormat.format(months);
  return `${label} ${label === '1' ? 'mês' : 'meses'}`;
}

/** Meses como a tela mostra (1 casa). Reserva pequena, mas existente, aparece como 0,1 e não como 0. */
export function roundReserveMonths(months: number): number {
  return months > 0 ? Math.max(0.1, Math.round(months * 10) / 10) : months;
}

/** Frase educativa (genérica, sem recomendar produto) para os meses cobertos pela reserva. */
export function reservePhrase(raw: number | null): { tone: 'success' | 'warning' | 'info'; text: string } {
  if (raw === null) {
    return {
      tone: 'info',
      text: 'Assim que houver despesas registradas, eu calculo quantos meses a sua reserva cobre.',
    };
  }
  // Compara com o mesmo número que o texto mostra, senão a frase contradiz o valor (5,96 → "6 meses").
  const months = roundReserveMonths(raw);
  if (months === 0) {
    return {
      tone: 'info',
      text: 'Reserva de emergência é um dinheiro de resgate rápido para imprevistos, como conserto ou perda de renda. Muita gente começa por ela, com o alvo de 3 a 6 meses de despesas. Cadastre um investimento do tipo "Reserva de emergência" para acompanhar aqui.',
    };
  }
  if (months < 3) {
    return {
      tone: 'warning',
      text: `Bom começo! Sua reserva cobre ${reserveMonthsLabel(months)} de despesas. Chegar a 3 meses já traz bastante tranquilidade; o alvo comum é 6.`,
    };
  }
  if (months < RESERVE_TARGET_MONTHS) {
    return {
      tone: 'info',
      text: `Sua reserva cobre ${reserveMonthsLabel(months)} de despesas. Falta pouco para o alvo comum de 6 meses.`,
    };
  }
  return {
    tone: 'success',
    text: `Sua reserva cobre ${reserveMonthsLabel(months)} de despesas: o colchão para imprevistos está montado. Mantenha ela em algo de resgate fácil.`,
  };
}

// --------------------------------------------------------------------- formulário

export interface InvestmentFormValues {
  name: string;
  type: InvestmentType;
  institution: string;
  /** Reais em texto pt-BR. */
  investedAmount: string;
  currentAmount: string;
  date: IsoDate;
  maturity: string;
  liquidity: Liquidity;
  goal: string;
  /** Vazio = atualização manual. */
  yieldIndex: '' | YieldIndex;
  /** Percentual do indexador em texto pt-BR (ex.: "110,5"). */
  yieldRate: string;
}

export type InvestmentFormErrors = Partial<Record<keyof InvestmentFormValues, string>>;

const reaisText = (cents: Cents) => formatBRL(cents).replace('R$', '').trim();

export function emptyInvestmentForm(today: IsoDate): InvestmentFormValues {
  return {
    name: '',
    type: 'cdb',
    institution: '',
    investedAmount: '',
    currentAmount: '',
    date: today,
    maturity: '',
    liquidity: 'daily',
    goal: '',
    yieldIndex: '',
    yieldRate: '',
  };
}

export function investmentToFormValues(i: Investment): InvestmentFormValues {
  return {
    name: i.name,
    type: i.type,
    institution: i.institution,
    investedAmount: reaisText(i.investedAmount),
    currentAmount: reaisText(i.currentAmount),
    date: i.date,
    maturity: i.maturity ?? '',
    liquidity: i.liquidity,
    goal: i.goal ?? '',
    yieldIndex: i.yieldIndex ?? '',
    yieldRate: i.yieldRate === undefined ? '' : String(i.yieldRate).replace('.', ','),
  };
}

/** Valida o formulário. Valor atual vazio = igual ao aplicado (acabou de aplicar). */
export function validateInvestmentForm(
  values: InvestmentFormValues,
): { ok: true; input: InvestmentInput } | { ok: false; errors: InvestmentFormErrors } {
  const errors: InvestmentFormErrors = {};
  const invested = parseBRL(values.investedAmount);
  const current = values.currentAmount.trim() === '' ? invested : parseBRL(values.currentAmount);
  if (invested === null || invested < 0) errors.investedAmount = 'Informe o valor aplicado em reais, ex.: 1.000,00.';
  if (values.currentAmount.trim() !== '' && (current === null || current < 0))
    errors.currentAmount = 'Informe o valor atual em reais, ex.: 1.050,00.';
  if (values.maturity !== '' && values.maturity < values.date) {
    errors.maturity = 'O vencimento não pode ser antes da data da aplicação.';
  }
  const rate = values.yieldRate.trim() === '' ? undefined : Number(values.yieldRate.trim().replace(',', '.'));
  if (rate !== undefined && !Number.isFinite(rate)) errors.yieldRate = 'Informe o percentual, ex.: 100 ou 110,5.';
  const input: InvestmentInput = {
    name: values.name,
    type: values.type,
    institution: values.institution,
    investedAmount: invested ?? 0,
    currentAmount: current ?? 0,
    date: values.date,
    maturity: values.maturity === '' ? undefined : values.maturity,
    liquidity: values.liquidity,
    // Texto vazio (e não undefined) para a edição conseguir apagar o objetivo: o patch ignora undefined.
    goal: values.goal.trim(),
    yieldIndex: values.yieldIndex === '' ? undefined : values.yieldIndex,
    yieldRate: rate !== undefined && Number.isFinite(rate) ? rate : undefined,
  };
  const parsed = investmentInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof InvestmentFormValues | undefined;
      if (key !== undefined && key in values && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input };
}
