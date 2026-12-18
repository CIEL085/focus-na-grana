import { accountBalance, walletTotal } from '@/lib/balances';
import type { Account, BalanceAdjustment, Transfer } from '@/types/entities';
import {
  accountInputSchema,
  accountUpdateSchema,
  balanceAdjustInputSchema,
  transferInputSchema,
} from '@/types/schemas';

import { parseInput } from '../shared/util';
import type { AccountsService, AccountWithBalance, ListOptions } from '../types';
import {
  COLUMNS,
  toAccount,
  toBalanceAdjustment,
  toTransfer,
  type AccountRow,
  type BalanceAdjustmentRow,
  type TransferRow,
} from './mappers';
import {
  insertOne,
  isUuid,
  requireUuid,
  rpc,
  selectById,
  toColumns,
  unwrap,
  updateById,
  type ApiContext,
} from './util';

const visible = (accounts: readonly Account[], options?: ListOptions): Account[] =>
  accounts.filter((a) => options?.includeArchived === true || !a.archived);

export function createAccountsService(ctx: ApiContext): AccountsService {
  const listAll = async (): Promise<Account[]> =>
    unwrap(await ctx.client.from('accounts').select('*').order('created_at').order('id')).map((row: AccountRow) =>
      toAccount(row),
    );

  const setArchived = async (id: string, archived: boolean): Promise<Account> =>
    toAccount(await updateById<AccountRow>(ctx, 'accounts', id, { archived }, 'Conta'));

  /** Contas com o saldo calculado em cima do livro-caixa inteiro. */
  const withBalances = async (options?: ListOptions): Promise<AccountWithBalance[]> => {
    const state = await ctx.load(['accounts', 'transactions', 'transfers', 'balanceAdjustments', 'invoicePayments']);
    return visible(state.accounts, options).map((a) => ({ ...a, balance: accountBalance(a, state) }));
  };

  return {
    list: async (options) => visible(await listAll(), options),

    listWithBalances: (options) => withBalances(options),

    getWallet: async () => {
      const state = await ctx.load(['accounts', 'transactions', 'transfers', 'balanceAdjustments', 'invoicePayments']);
      return {
        total: walletTotal(state.accounts, state),
        accounts: state.accounts.filter((a) => !a.archived).map((a) => ({ ...a, balance: accountBalance(a, state) })),
      };
    },

    get: async (id) => toAccount(await selectById<AccountRow>(ctx, 'accounts', id, 'Conta')),

    create: async (input) => {
      const data = parseInput(accountInputSchema, input);
      return toAccount(await insertOne<AccountRow>(ctx, 'accounts', toColumns(data, COLUMNS.account)));
    },

    update: async (id, patch) => {
      const data = parseInput(accountUpdateSchema, patch);
      return toAccount(await updateById<AccountRow>(ctx, 'accounts', id, toColumns(data, COLUMNS.account), 'Conta'));
    },

    archive: (id) => setArchived(id, true),
    unarchive: (id) => setArchived(id, false),

    adjustBalance: async (input) => {
      const data = parseInput(balanceAdjustInputSchema, input);
      requireUuid(data.accountId, 'Conta');
      const row = await ctx.write(() =>
        rpc<BalanceAdjustmentRow>(ctx, 'adjust_account_balance', {
          p_account_id: data.accountId,
          p_actual_balance: data.actualBalance,
          p_date: data.date ?? ctx.today(),
          p_note: data.note ?? null,
        }),
      );
      return toBalanceAdjustment(row);
    },

    transfer: async (input) => {
      const data = parseInput(transferInputSchema, input);
      requireUuid(data.fromAccountId, 'Conta de origem');
      requireUuid(data.toAccountId, 'Conta de destino');
      const row = await ctx.write(() =>
        rpc<TransferRow>(ctx, 'transfer_between_accounts', {
          p_from_account_id: data.fromAccountId,
          p_to_account_id: data.toAccountId,
          p_amount: data.amount,
          p_date: data.date ?? ctx.today(),
          p_note: data.note ?? null,
          p_today: ctx.today(),
        }),
      );
      return toTransfer(row);
    },

    listTransfers: async (accountId) => {
      if (accountId !== undefined && !isUuid(accountId)) return [];
      let query = ctx.client.from('transfers').select('*');
      if (accountId !== undefined) {
        query = query.or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`);
      }
      const rows = unwrap(await query.order('date', { ascending: false }).order('created_at').order('id'));
      return rows.map((row: TransferRow): Transfer => toTransfer(row));
    },

    listAdjustments: async (accountId) => {
      if (accountId !== undefined && !isUuid(accountId)) return [];
      let query = ctx.client.from('balance_adjustments').select('*');
      if (accountId !== undefined) query = query.eq('account_id', accountId);
      const rows = unwrap(await query.order('date', { ascending: false }).order('created_at').order('id'));
      return rows.map((row: BalanceAdjustmentRow): BalanceAdjustment => toBalanceAdjustment(row));
    },
  };
}
