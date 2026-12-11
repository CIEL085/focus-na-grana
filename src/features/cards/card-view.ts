/** Lógica pura das telas de cartões (wallet, fatura, gráficos). */
import type { InvoiceStatus } from '@/lib/invoices';
import type { Invoice } from '@/services/types';
import type { Category, Cents, IsoDate, Transaction } from '@/types/entities';

export const INVOICE_STATUS: Record<
  InvoiceStatus,
  { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info' }
> = {
  open: { label: 'Aberta', tone: 'info' },
  closed: { label: 'Fechada', tone: 'warning' },
  overdue: { label: 'Atrasada', tone: 'danger' },
  paid: { label: 'Paga', tone: 'success' },
  empty: { label: 'Sem lançamentos', tone: 'neutral' },
};

/** Faturas que dá para pagar agora (o serviço recusa as outras). */
export const isPayable = (invoice: Pick<Invoice, 'status' | 'total'>) =>
  (invoice.status === 'closed' || invoice.status === 'overdue') && invoice.total > 0;

/** Cor da barra de limite: avisa a partir de 70% (mesmo corte do Fox) e alerta a partir de 90%. */
/** Paradas da cor do limite disponível, da folga ao fim: verde → amarelo → laranja da marca → vermelho. */
const LIMIT_STOPS: readonly { at: number; token: string }[] = [
  { at: 1, token: '--success' },
  { at: 0.6, token: '--success' },
  { at: 0.4, token: '--warning' },
  { at: 0.2, token: '--brand-500' },
  { at: 0.05, token: '--danger' },
  { at: 0, token: '--danger' },
];

/**
 * Cor da barra de limite pela fração ainda disponível (0 a 1), mudando aos poucos entre os tokens da paleta.
 * Devolve CSS pronto: `var(--token)` ou `color-mix` entre dois tokens vizinhos.
 */
export function limitColor(availableRatio: number): string {
  const r = Math.min(Math.max(availableRatio, 0), 1);
  for (let i = 1; i < LIMIT_STOPS.length; i++) {
    const hi = LIMIT_STOPS[i - 1];
    const lo = LIMIT_STOPS[i];
    if (!hi || !lo || r < lo.at) continue;
    if (hi.token === lo.token) return `var(${lo.token})`;
    const towardHi = Math.round(((r - lo.at) / (hi.at - lo.at)) * 100);
    if (towardHi >= 100) return `var(${hi.token})`;
    if (towardHi <= 0) return `var(${lo.token})`;
    return `color-mix(in oklab, var(${hi.token}) ${towardHi}%, var(${lo.token}))`;
  }
  return 'var(--danger)';
}

export const wrapIndex = (index: number, count: number) => (count > 0 ? ((index % count) + count) % count : 0);

/** Quantos cartões aparecem empilhados atrás do da frente. */
export const STACK_BEHIND = 2;

/** Posição de um cartão na pilha: 0 é o da frente; atrás dele só aparecem `STACK_BEHIND`. */
export function stackDepth(index: number, active: number, count: number): { depth: number; visible: boolean } {
  const depth = wrapIndex(index - active, count);
  return { depth, visible: depth <= STACK_BEHIND };
}

/** Cartões de trás que aparecem na pilha (a borda visível vira botão de seleção), do mais próximo ao mais distante. */
export function backCardSelectors(count: number, active: number): { index: number; depth: number }[] {
  const selectors: { index: number; depth: number }[] = [];
  for (let depth = 1; depth <= Math.min(STACK_BEHIND, count - 1); depth++) {
    selectors.push({ index: wrapIndex(active + depth, count), depth });
  }
  return selectors;
}

/** Diálogo responsivo: enquanto aberto fica no modo da abertura (trocar a árvore apagaria o formulário). */
export const frozenWhileOpen = <T>(frozen: T, live: T, open: boolean): T => (open ? frozen : live);

export interface DayGroup {
  date: IsoDate;
  total: Cents;
  transactions: Transaction[];
}

/** Linha do tempo: agrupa por data da compra mantendo a ordem recebida (mais recente primeiro). */
export function groupByDay(transactions: readonly Transaction[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const tx of transactions) {
    const last = groups.at(-1);
    if (last?.date === tx.date) {
      last.transactions.push(tx);
      last.total += tx.amount;
    } else {
      groups.push({ date: tx.date, total: tx.amount, transactions: [tx] });
    }
  }
  return groups;
}

export interface CategorySlice {
  categoryId: string;
  name: string;
  /** Cor da categoria (dado do usuário) ou, sem categoria, o token de texto secundário. */
  color: string;
  total: Cents;
}

export function spendingByCategory(
  transactions: readonly Transaction[],
  categories: readonly Pick<Category, 'id' | 'name' | 'color'>[],
): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, Cents>();
  for (const tx of transactions) totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
  return [...totals.entries()]
    .map(([categoryId, total]) => {
      const category = byId.get(categoryId);
      return {
        categoryId,
        name: category?.name ?? 'Sem categoria',
        color: category?.color ?? 'var(--text-muted)',
        total,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Faturas mostradas no detalhe: as `pastCount` anteriores à atual (mais qualquer anterior ainda a pagar), a atual
 * (mesmo sem lançamentos) e todas as futuras (parcelas). `list` vem do serviço (só meses com lançamentos), em ordem
 * cronológica.
 */
export function invoiceWindow(list: readonly Invoice[], current: Invoice, pastCount = 3): Invoice[] {
  const before = list.filter((i) => i.month < current.month);
  const recent = new Set(before.slice(-pastCount).map((i) => i.month));
  const past = before.filter((i) => recent.has(i.month) || isPayable(i));
  const future = list.filter((i) => i.month > current.month);
  return [...past, current, ...future];
}
