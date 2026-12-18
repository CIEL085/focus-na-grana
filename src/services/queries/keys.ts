/**
 * Chaves do TanStack Query, centralizadas. Cada domínio tem uma chave-raiz (`all`) que serve
 * para invalidar tudo dele de uma vez.
 */
import type { QueryClient } from '@tanstack/react-query';

import type { ProjectionScenario } from '@/lib/projection';
import type { YearMonth } from '@/types/entities';

import type { ListOptions, TipFilters, TransactionFilters } from '../types';

export const queryKeys = {
  accounts: {
    all: ['accounts'] as const,
    list: (options?: ListOptions) => ['accounts', 'list', options ?? {}] as const,
    balances: (options?: ListOptions) => ['accounts', 'balances', options ?? {}] as const,
    wallet: ['accounts', 'wallet'] as const,
    detail: (id: string) => ['accounts', 'detail', id] as const,
    transfers: (accountId?: string) => ['accounts', 'transfers', accountId ?? 'all'] as const,
    adjustments: (accountId?: string) => ['accounts', 'adjustments', accountId ?? 'all'] as const,
  },
  cards: {
    all: ['cards'] as const,
    list: ['cards', 'list'] as const,
    usage: ['cards', 'usage'] as const,
    detail: (id: string) => ['cards', 'detail', id] as const,
    invoices: (cardId: string) => ['cards', 'invoices', cardId] as const,
    invoice: (cardId: string, month: YearMonth) => ['cards', 'invoice', cardId, month] as const,
  },
  categories: {
    all: ['categories'] as const,
    list: (options?: ListOptions) => ['categories', 'list', options ?? {}] as const,
    detail: (id: string) => ['categories', 'detail', id] as const,
  },
  tags: {
    all: ['tags'] as const,
    list: ['tags', 'list'] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (filters?: TransactionFilters) => ['transactions', 'list', filters ?? {}] as const,
    detail: (id: string) => ['transactions', 'detail', id] as const,
  },
  debts: {
    all: ['debts'] as const,
    list: ['debts', 'list'] as const,
    detail: (id: string) => ['debts', 'detail', id] as const,
    installments: (debtId: string) => ['debts', 'installments', debtId] as const,
  },
  investments: {
    all: ['investments'] as const,
    list: ['investments', 'list'] as const,
    detail: (id: string) => ['investments', 'detail', id] as const,
  },
  goals: {
    all: ['goals'] as const,
    list: (options?: ListOptions) => ['goals', 'list', options ?? {}] as const,
    progress: (options?: ListOptions) => ['goals', 'progress', options ?? {}] as const,
    detail: (id: string) => ['goals', 'detail', id] as const,
    contributions: (goalId: string) => ['goals', 'contributions', goalId] as const,
  },
  tips: {
    all: ['tips'] as const,
    list: (filters?: TipFilters) => ['tips', 'list', filters ?? {}] as const,
    detail: (id: string) => ['tips', 'detail', id] as const,
  },
  settings: {
    all: ['settings'] as const,
    detail: ['settings', 'detail'] as const,
  },
  automations: {
    all: ['automations'] as const,
    settings: ['automations', 'settings'] as const,
    foxMessages: ['automations', 'foxMessages'] as const,
    importJobs: ['automations', 'importJobs'] as const,
    importJob: (id: string) => ['automations', 'importJob', id] as const,
    importRows: (jobId: string) => ['automations', 'importRows', jobId] as const,
  },
  reports: {
    all: ['reports'] as const,
    month: (month: YearMonth) => ['reports', 'month', month] as const,
    cashFlow: (endMonth: YearMonth, months: number) => ['reports', 'cashFlow', endMonth, months] as const,
    netWorth: ['reports', 'netWorth'] as const,
    projection: (months: number, scenario?: ProjectionScenario) =>
      ['reports', 'projection', months, scenario ?? {}] as const,
    categorySpending: (endMonth: YearMonth, months: number) =>
      ['reports', 'categorySpending', endMonth, months] as const,
    upcomingBills: (days: number) => ['reports', 'upcomingBills', days] as const,
  },
} as const;

/**
 * Operações que movimentam dinheiro (pagar, lançar, transferir...) afetam saldos, faturas, dívidas,
 * metas vinculadas e relatórios ao mesmo tempo. Invalidamos tudo isso junto: simples e sempre correto.
 */
export function invalidateMoney(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.cards.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.debts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.goals.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.investments.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
  ]).then(() => undefined);
}
