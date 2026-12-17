import { accountBalance, accountBalanceAt, walletTotal } from '@/lib/balances';
import type { Account, BalanceAdjustment, Transfer } from '@/types/entities';
import {
  accountInputSchema,
  accountUpdateSchema,
  balanceAdjustInputSchema,
  transferInputSchema,
} from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { AccountsService, AccountWithBalance, ListOptions } from '../types';
import { readState, run, today, writeState } from './store';
import { applyPatch, findById, newId, parseInput, replaceById } from '../shared/util';

const visible = (accounts: readonly Account[], options?: ListOptions): Account[] =>
  accounts.filter((a) => options?.includeArchived === true || !a.archived);

export function createAccountsService(): AccountsService {
  const withBalances = (accounts: readonly Account[]): AccountWithBalance[] => {
    const ledger = readState();
    return accounts.map((a) => ({ ...a, balance: accountBalance(a, ledger) }));
  };

  const setArchived = (id: string, archived: boolean): Account => {
    const state = readState();
    const next: Account = { ...findById(state.accounts, id, 'Conta'), archived };
    writeState({ ...state, accounts: replaceById(state.accounts, next) });
    return next;
  };

  return {
    list: (options) => run(() => visible(readState().accounts, options)),

    listWithBalances: (options) => run(() => withBalances(visible(readState().accounts, options))),

    getWallet: () =>
      run(() => {
        const state = readState();
        return {
          total: walletTotal(state.accounts, state),
          accounts: withBalances(state.accounts.filter((a) => !a.archived)),
        };
      }),

    get: (id) => run(() => findById(readState().accounts, id, 'Conta')),

    create: (input) =>
      run(() => {
        const data = parseInput(accountInputSchema, input);
        const state = readState();
        const account: Account = {
          id: newId(),
          name: data.name,
          type: data.type,
          institution: data.institution ?? '',
          initialBalance: data.initialBalance ?? 0,
          color: data.color,
          icon: data.icon,
          includeInWallet: data.includeInWallet ?? true,
          archived: data.archived ?? false,
        };
        writeState({ ...state, accounts: [...state.accounts, account] });
        return account;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(accountUpdateSchema, patch);
        const state = readState();
        const next = applyPatch(findById(state.accounts, id, 'Conta'), data);
        writeState({ ...state, accounts: replaceById(state.accounts, next) });
        return next;
      }),

    archive: (id) => run(() => setArchived(id, true)),
    unarchive: (id) => run(() => setArchived(id, false)),

    adjustBalance: (input) =>
      run(() => {
        const data = parseInput(balanceAdjustInputSchema, input);
        const state = readState();
        const account = findById(state.accounts, data.accountId, 'Conta');
        const date = data.date ?? today();
        // O saldo informado vale NA DATA do ajuste: compara com o saldo daquele dia, não com o de hoje.
        const difference = data.actualBalance - accountBalanceAt(account, state, date);
        if (difference === 0)
          throw new ValidationError([{ path: 'actualBalance', message: 'O saldo informado já é o saldo atual.' }]);
        const adjustment: BalanceAdjustment = {
          id: newId(),
          accountId: account.id,
          amount: difference,
          date,
          ...(data.note !== undefined && data.note !== '' && { note: data.note }),
        };
        writeState({ ...state, balanceAdjustments: [...state.balanceAdjustments, adjustment] });
        return adjustment;
      }),

    transfer: (input) =>
      run(() => {
        const data = parseInput(transferInputSchema, input);
        const state = readState();
        const from = findById(state.accounts, data.fromAccountId, 'Conta de origem');
        const to = findById(state.accounts, data.toAccountId, 'Conta de destino');
        if (from.archived || to.archived)
          throw new ConflictError('Não é possível transferir de ou para uma conta arquivada.');
        // Transferência muda o saldo na hora: agendar para o futuro mexeria na carteira de hoje.
        const date = data.date ?? today();
        if (date > today())
          throw new ValidationError([{ path: 'date', message: 'A transferência não pode ter data futura.' }]);
        const transfer: Transfer = {
          id: newId(),
          fromAccountId: from.id,
          toAccountId: to.id,
          amount: data.amount,
          date,
          ...(data.note !== undefined && data.note !== '' && { note: data.note }),
        };
        writeState({ ...state, transfers: [...state.transfers, transfer] });
        return transfer;
      }),

    listTransfers: (accountId) =>
      run(() =>
        readState()
          .transfers.filter(
            (t) => accountId === undefined || t.fromAccountId === accountId || t.toAccountId === accountId,
          )
          .sort((a, b) => b.date.localeCompare(a.date)),
      ),

    listAdjustments: (accountId) =>
      run(() =>
        readState()
          .balanceAdjustments.filter((a) => accountId === undefined || a.accountId === accountId)
          .sort((a, b) => b.date.localeCompare(a.date)),
      ),
  };
}
