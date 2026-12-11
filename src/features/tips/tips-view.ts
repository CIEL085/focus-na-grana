import { CARD_WORRY_RATIO } from '@/components/mascot/engine';
import type { CashFlowPoint, CardUsage, GoalProgress } from '@/services/types';
import type { Cents, Investment, Tip } from '@/types/entities';

export const EDUCATIONAL_NOTICE = 'Conteúdo educativo, não é recomendação de investimento.';

/** Card clicável de dica: fundo da página por dentro de um card, borda que acende no hover. */
export const TILE_CLASS =
  'rounded-input border-border bg-canvas hover:border-brand-500/60 flex h-full w-full flex-col items-start gap-2 border p-4 text-left transition-colors duration-150';

/** Temas do filtro da biblioteca. Uma dica entra no tema se tiver alguma das tags dele. */
export const TIP_THEMES = [
  { id: 'reserva', label: 'Reserva de emergência', tags: ['reserva', 'liquidez'] },
  { id: 'juros', label: 'Juros compostos', tags: ['juros compostos', 'inflação'] },
  { id: 'renda', label: 'Renda fixa × variável', tags: ['renda fixa', 'renda variável'] },
  { id: 'diversificacao', label: 'Diversificação', tags: ['diversificação'] },
  { id: 'dividas', label: 'Dívidas', tags: ['dívidas', 'financiamento', 'atrasos'] },
  { id: 'orcamento', label: 'Orçamento', tags: ['orçamento', 'cortes', 'assinaturas', 'hábitos'] },
  { id: 'cartao', label: 'Cartão de crédito', tags: ['cartão', 'parcelamento'] },
] as const;

export type TipThemeId = (typeof TIP_THEMES)[number]['id'];
export type TipTheme = (typeof TIP_THEMES)[number];
export type TipLevel = 'basic' | 'intermediate';

export const TIP_LEVEL_LABEL: Record<TipLevel, string> = { basic: 'Básico', intermediate: 'Intermediário' };

/** Tags de assunto que pedem alguma base antes: o resto é básico. */
const INTERMEDIATE_TAGS = new Set([
  'renda variável',
  'diversificação',
  'risco',
  'financiamento',
  'inflação',
  'liquidez',
]);

export function tipThemes(tip: Pick<Tip, 'tags'>): TipTheme[] {
  return TIP_THEMES.filter((theme) => theme.tags.some((t) => tip.tags.includes(t)));
}

export function tipLevel(tip: Pick<Tip, 'tags'>): TipLevel {
  return tip.tags.some((t) => INTERMEDIATE_TAGS.has(t)) ? 'intermediate' : 'basic';
}

/** Minutos de leitura a ~200 palavras por minuto, no mínimo 1. */
export function readingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Minúsculas e sem acento, para a busca achar "credito" em "crédito". */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function filterTips(tips: readonly Tip[], filters: { text: string; theme: TipThemeId | null }): Tip[] {
  const query = normalizeSearch(filters.text);
  const theme = TIP_THEMES.find((t) => t.id === filters.theme);
  return tips.filter((tip) => {
    if (theme && !theme.tags.some((t) => tip.tags.includes(t))) return false;
    if (query === '') return true;
    return normalizeSearch(`${tip.title} ${tip.body} ${tip.tags.join(' ')}`).includes(query);
  });
}

/** Quebra o texto em parágrafos (linha em branco) para o detalhe da dica. */
export function paragraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

// ------------------------------------------------------------- dicas para você

/** Média das despesas dos 3 meses antes do último ponto (o mesmo critério da reserva no Fox). */
export function averageExpensesFrom(cashFlow: readonly Pick<CashFlowPoint, 'expenses'>[]): Cents | null {
  const previous = cashFlow.slice(-4, -1);
  if (previous.length === 0) return null;
  return Math.round(previous.reduce((sum, p) => sum + p.expenses, 0) / previous.length);
}

export function reserveAmountOf(investments: readonly Pick<Investment, 'type' | 'currentAmount'>[]): Cents {
  return investments.filter((i) => i.type === 'emergency_reserve').reduce((s, i) => s + i.currentAmount, 0);
}

export interface UserStatus {
  /** Meses de despesas cobertos pela reserva (`null` sem despesa de referência). */
  reserveMonths: number | null;
  /** Maior uso de limite entre os cartões (0 a 1+), `null` sem cartão. */
  maxCardRatio: number | null;
  goalsBehind: number;
}

export function userStatusFrom(d: {
  cashFlow: readonly Pick<CashFlowPoint, 'expenses'>[];
  investments: readonly Pick<Investment, 'type' | 'currentAmount'>[];
  cards: readonly Pick<CardUsage, 'usedRatio'>[];
  goals: readonly (Pick<GoalProgress, 'pace'> & { goal: Pick<GoalProgress['goal'], 'status'> })[];
}): UserStatus {
  const avg = averageExpensesFrom(d.cashFlow);
  return {
    reserveMonths: avg === null || avg <= 0 ? null : reserveAmountOf(d.investments) / avg,
    maxCardRatio: d.cards.length === 0 ? null : Math.max(...d.cards.map((c) => c.usedRatio)),
    goalsBehind: d.goals.filter((g) => g.goal.status === 'active' && g.pace === 'behind').length,
  };
}

/** Abaixo disso a reserva ainda pede atenção (a referência comum é de 3 a 6 meses). */
export const RESERVE_LOW_MONTHS = 3;

export interface TipForYou {
  tip: Tip;
  /** Por que essa dica apareceu, em tom de conversa. */
  reason: string;
}

/**
 * Três dicas escolhidas pela situação: sem reserva → reserva; cartão muito usado → cartão; meta atrasada → metas.
 * Completa com dicas de base (orçamento, hábitos) para sempre mostrar até `count`.
 */
export function tipsForYou(tips: readonly Tip[], status: UserStatus, count = 3): TipForYou[] {
  const wants: { tag: string; reason: string }[] = [];
  if (status.reserveMonths === null || status.reserveMonths < RESERVE_LOW_MONTHS) {
    wants.push({
      tag: 'reserva',
      // null = sem despesas para medir (a reserva pode existir); 0 = reserva zerada.
      reason:
        status.reserveMonths === null
          ? 'Ainda não há despesas registradas nos últimos meses para medir quantos meses sua reserva cobre.'
          : status.reserveMonths <= 0
            ? 'Você ainda não tem reserva de emergência: um ótimo primeiro passo.'
            : 'Sua reserva ainda cobre menos de 3 meses de despesas.',
    });
  }
  if (status.maxCardRatio !== null && status.maxCardRatio > CARD_WORRY_RATIO) {
    wants.push({
      tag: 'cartão',
      reason: `Um dos seus cartões está com ${Math.round(status.maxCardRatio * 100)}% do limite em uso.`,
    });
  }
  if (status.goalsBehind > 0) {
    wants.push({
      tag: 'metas',
      reason:
        status.goalsBehind === 1
          ? 'Uma das suas metas está um pouco atrás do ritmo.'
          : `${status.goalsBehind} metas estão um pouco atrás do ritmo.`,
    });
  }
  const fallback = [
    { tag: 'orçamento', reason: 'Uma base que ajuda em qualquer fase.' },
    { tag: 'hábitos', reason: 'Um hábito simples que faz diferença.' },
    { tag: 'juros compostos', reason: 'Para entender como o dinheiro cresce.' },
  ];

  const picked: TipForYou[] = [];
  const take = (want: { tag: string; reason: string }) => {
    const tip = tips.find((t) => t.tags.includes(want.tag) && !picked.some((p) => p.tip.id === t.id));
    if (tip && picked.length < count) picked.push({ tip, reason: want.reason });
  };
  // Uma por situação primeiro; depois a segunda de cada situação; depois as de base
  wants.forEach(take);
  wants.forEach(take);
  fallback.forEach(take);
  for (const tip of tips) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.tip.id === tip.id)) picked.push({ tip, reason: 'Para ir aprendendo aos poucos.' });
  }
  return picked;
}
