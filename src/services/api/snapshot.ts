/**
 * `loadSnapshot`: um retrato dos dados da pessoa no formato `AppData`, para os cálculos de `src/lib`
 * (relatórios, faturas, progresso de metas) e para exportar o JSON.
 *
 * O Supabase corta cada consulta em 1.000 linhas (`api.max_rows`): cada tabela é lida em páginas, com ordenação
 * total (`created_at, id`; lançamentos por `date, created_at, installment_n, id`, que é também a ordem do `exportAll`) para nenhuma linha repetir ou sumir entre uma página e outra.
 * shortcut: lê TUDO de uma vez (serve para alguns milhares de lançamentos por pessoa); passando disso, filtrar por
 * período no servidor e agregar em SQL.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { DEFAULT_TIME_ZONE } from '@/lib/dates';
import type { AppData } from '@/types/entities';

import {
  toAccount,
  toBalanceAdjustment,
  toCard,
  toCategory,
  toDebt,
  toGoal,
  toGoalContribution,
  toInvestment,
  toInvoicePayment,
  toSettings,
  toTag,
  toTip,
  toTransaction,
  toTransfer,
  type AccountRow,
  type BalanceAdjustmentRow,
  type CardRow,
  type CategoryRow,
  type DebtRow,
  type GoalContributionRow,
  type GoalRow,
  type InvestmentRow,
  type InvoicePaymentRow,
  type ProfileRow,
  type TagRow,
  type TipRow,
  type TransactionRow,
  type TransferRow,
} from './mappers';
import { unwrap } from './util';

/** Tabelas (chaves de `AppData`) que dá para pedir. */
export type SnapshotPart = keyof AppData;

export const ALL_PARTS: readonly SnapshotPart[] = [
  'accounts',
  'cards',
  'categories',
  'tags',
  'transactions',
  'debts',
  'investments',
  'goals',
  'goalContributions',
  'tips',
  'settings',
  'transfers',
  'balanceAdjustments',
  'invoicePayments',
];

/** Tamanho da página: igual ao `max_rows` padrão do Supabase (maior que isso o servidor corta). */
export const PAGE_SIZE = 1000;

/** Lê todas as linhas de uma consulta, página por página, até vir uma página incompleta. */
async function fetchAll<R>(
  client: SupabaseClient,
  table: string,
  columns = '*',
  order: readonly [string, boolean][] = [
    ['created_at', true],
    ['id', true],
  ],
): Promise<R[]> {
  const rows: R[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client.from(table).select(columns);
    for (const [column, ascending] of order) query = query.order(column, { ascending });
    const page = unwrap(await query.range(from, from + PAGE_SIZE - 1)) as unknown as R[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

const DEFAULT_SETTINGS: AppData['settings'] = {
  theme: 'system',
  monthStartDay: 1,
  timezone: DEFAULT_TIME_ZONE,
  reducedMotion: false,
  mascotEnabled: true,
  tipsFrequency: 'normal',
  displayName: '',
};

/**
 * Lê as tabelas pedidas em paralelo (todas, por padrão). As não pedidas voltam vazias (ou com as configurações
 * padrão): quem pede só uma parte só deve usar essa parte.
 */
export async function loadSnapshot(
  client: SupabaseClient,
  parts: readonly SnapshotPart[] = ALL_PARTS,
): Promise<AppData> {
  const want = new Set(parts);
  const get = <R, T>(part: SnapshotPart, load: () => Promise<R[]>, map: (row: R) => T): Promise<T[]> =>
    want.has(part) ? load().then((rows) => rows.map(map)) : Promise.resolve([]);

  const [
    accounts,
    cards,
    categories,
    tags,
    transactions,
    debts,
    investments,
    goals,
    goalContributions,
    tips,
    transfers,
    balanceAdjustments,
    invoicePayments,
    settings,
  ] = await Promise.all([
    get('accounts', () => fetchAll<AccountRow>(client, 'accounts'), toAccount),
    get(
      'cards',
      () => fetchAll<CardRow>(client, 'cards', '*, card_rules(from_invoice_month, closing_day, due_day)'),
      toCard,
    ),
    get('categories', () => fetchAll<CategoryRow>(client, 'categories'), toCategory),
    get('tags', () => fetchAll<TagRow>(client, 'tags'), toTag),
    get(
      'transactions',
      () =>
        fetchAll<TransactionRow>(client, 'transactions', '*, transaction_tags(tag_id)', [
          ['date', true],
          ['created_at', true],
          ['installment_n', true],
          ['id', true],
        ]),
      toTransaction,
    ),
    get('debts', () => fetchAll<DebtRow>(client, 'debts'), toDebt),
    get('investments', () => fetchAll<InvestmentRow>(client, 'investments'), toInvestment),
    get('goals', () => fetchAll<GoalRow>(client, 'goals', '*, goal_investments(investment_id)'), toGoal),
    get('goalContributions', () => fetchAll<GoalContributionRow>(client, 'goal_contributions'), toGoalContribution),
    get('tips', () => fetchAll<TipRow>(client, 'tips', '*', [['id', true]]), toTip),
    get('transfers', () => fetchAll<TransferRow>(client, 'transfers'), toTransfer),
    get('balanceAdjustments', () => fetchAll<BalanceAdjustmentRow>(client, 'balance_adjustments'), toBalanceAdjustment),
    get('invoicePayments', () => fetchAll<InvoicePaymentRow>(client, 'invoice_payments'), toInvoicePayment),
    want.has('settings') ? loadSettings(client) : Promise.resolve(DEFAULT_SETTINGS),
  ]);

  return {
    accounts,
    cards,
    categories,
    tags,
    transactions,
    debts,
    investments,
    goals,
    goalContributions,
    tips,
    settings,
    transfers,
    balanceAdjustments,
    invoicePayments,
  };
}

/** Configurações = a linha de `profiles` da pessoa logada (a RLS só deixa ver a própria). */
export async function loadSettings(client: SupabaseClient): Promise<AppData['settings']> {
  const row = unwrap(await client.from('profiles').select('*').maybeSingle()) as ProfileRow | null;
  return row ? toSettings(row) : DEFAULT_SETTINGS;
}
