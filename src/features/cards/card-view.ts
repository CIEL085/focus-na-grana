/** Lógica pura das telas de cartões (wallet, fatura, gráficos). */
import type { ProgressTone } from '@/components/ui';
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
export function usageTone(usedRatio: number): ProgressTone {
  if (usedRatio >= 0.9) return 'danger';
  if (usedRatio >= 0.7) return 'warning';
  return 'brand';
}

export const wrapIndex = (index: number, count: number) => (count > 0 ? ((index % count) + count) % count : 0);

/** Quantos cartões aparecem empilhados atrás do da frente. */
export const STACK_BEHIND = 2;

/** Posição de um cartão na pilha: 0 é o da frente; atrás dele só aparecem `STACK_BEHIND`. */
export function stackDepth(index: number, active: number, count: number): { depth: number; visible: boolean } {
  const depth = wrapIndex(index - active, count);
  return { depth, visible: depth <= STACK_BEHIND };
}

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
