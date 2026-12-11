/** Filtros combináveis da tela de gastos variáveis: estado da tela → filtros do serviço e chips removíveis. */
import { formatDate } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import type { TransactionFilters } from '@/services/types';
import type { YearMonth } from '@/types/entities';

export interface VariableFilterState {
  /** `month` usa o mês da topbar; `custom` usa `from`/`to`. */
  period: 'month' | 'custom';
  from: string;
  to: string;
  categoryIds: string[];
  tagIds: string[];
  /** '' (todos), `card:<id>` ou `account:<id>`. */
  source: string;
  /** Faixa de valor em reais, como digitada. */
  min: string;
  max: string;
  text: string;
}

export const EMPTY_FILTERS: VariableFilterState = {
  period: 'month',
  from: '',
  to: '',
  categoryIds: [],
  tagIds: [],
  source: '',
  min: '',
  max: '',
  text: '',
};

/** Valor ilegível é ignorado (não filtra) em vez de esvaziar a lista. */
const cents = (text: string) => {
  const value = text.trim() === '' ? null : parseBRL(text);
  return value !== null && value >= 0 ? value : undefined;
};

export function toServiceFilters(state: VariableFilterState, month: YearMonth): TransactionFilters {
  const [sourceKind, sourceId] = state.source.split(':');
  const min = cents(state.min);
  const max = cents(state.max);
  const custom = state.period === 'custom';
  return {
    kind: 'variable',
    ...(custom ? {} : { month }),
    ...(custom && state.from ? { from: state.from } : {}),
    ...(custom && state.to ? { to: state.to } : {}),
    ...(state.categoryIds.length > 0 ? { categoryIds: state.categoryIds } : {}),
    ...(state.tagIds.length > 0 ? { tagIds: state.tagIds } : {}),
    ...(sourceKind === 'card' && sourceId ? { cardId: sourceId } : {}),
    ...(sourceKind === 'account' && sourceId ? { accountId: sourceId } : {}),
    ...(min !== undefined ? { minAmount: min } : {}),
    ...(max !== undefined ? { maxAmount: max } : {}),
    ...(state.text.trim() ? { text: state.text.trim() } : {}),
  };
}

export interface ActiveChip {
  key: string;
  label: string;
  /** Estado sem este filtro. */
  without: VariableFilterState;
}

export interface FilterNames {
  category: (id: string) => string;
  tag: (id: string) => string;
  /** Nome de `card:<id>` / `account:<id>`. */
  source: (value: string) => string;
}

/** Um chip por filtro ativo (o período do mês da topbar não conta: é o padrão da tela). */
export function activeChips(state: VariableFilterState, names: FilterNames): ActiveChip[] {
  const chips: ActiveChip[] = [];
  if (state.period === 'custom' && (state.from || state.to)) {
    const from = state.from ? formatDate(state.from) : 'o início';
    const to = state.to ? formatDate(state.to) : 'hoje em diante';
    chips.push({
      key: 'period',
      label: `De ${from} até ${to}`,
      without: { ...state, period: 'month', from: '', to: '' },
    });
  }
  for (const id of state.categoryIds) {
    chips.push({
      key: `cat:${id}`,
      label: names.category(id),
      without: { ...state, categoryIds: state.categoryIds.filter((c) => c !== id) },
    });
  }
  for (const id of state.tagIds) {
    chips.push({
      key: `tag:${id}`,
      label: `#${names.tag(id)}`,
      without: { ...state, tagIds: state.tagIds.filter((t) => t !== id) },
    });
  }
  if (state.source) chips.push({ key: 'source', label: names.source(state.source), without: { ...state, source: '' } });
  const min = cents(state.min);
  const max = cents(state.max);
  if (min !== undefined)
    chips.push({ key: 'min', label: `A partir de ${formatBRL(min)}`, without: { ...state, min: '' } });
  if (max !== undefined) chips.push({ key: 'max', label: `Até ${formatBRL(max)}`, without: { ...state, max: '' } });
  if (state.text.trim()) chips.push({ key: 'text', label: `“${state.text.trim()}”`, without: { ...state, text: '' } });
  return chips;
}
