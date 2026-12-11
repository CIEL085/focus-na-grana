import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { LedgerData } from '@/lib/balances';

import { services } from '../index';
import type { ListOptions } from '../types';
import type { AccountInput, AccountUpdate, BalanceAdjustInput, TransferInput } from '@/types/schemas';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

export function useAccounts(options?: ListOptions) {
  return useQuery({ queryKey: queryKeys.accounts.list(options), queryFn: () => services.accounts.list(options) });
}

/** Contas com o saldo atual de cada uma. */
export function useAccountBalances(options?: ListOptions) {
  return useQuery({
    queryKey: queryKeys.accounts.balances(options),
    queryFn: () => services.accounts.listWithBalances(options),
  });
}

/** Total da carteira + saldo por conta. */
export function useWallet() {
  return useQuery({ queryKey: queryKeys.accounts.wallet, queryFn: () => services.accounts.getWallet() });
}

export function useAccount(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.accounts.detail(id ?? ''),
    queryFn: () => services.accounts.get(requireId(id)),
    enabled: id !== undefined,
  });
}

export function useTransfers(accountId?: string) {
  return useQuery({
    queryKey: queryKeys.accounts.transfers(accountId),
    queryFn: () => services.accounts.listTransfers(accountId),
  });
}

export function useBalanceAdjustments(accountId?: string) {
  return useQuery({
    queryKey: queryKeys.accounts.adjustments(accountId),
    queryFn: () => services.accounts.listAdjustments(accountId),
  });
}

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountInput) => services.accounts.create(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; patch: AccountUpdate }) => services.accounts.update(vars.id, vars.patch),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useArchiveAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.accounts.archive(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useUnarchiveAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.accounts.unarchive(id),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

/** "Conferi o app do banco e está R$ X". */
export function useAdjustBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BalanceAdjustInput) => services.accounts.adjustBalance(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

export function useTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TransferInput) => services.accounts.transfer(input),
    onSuccess: () => invalidateMoney(queryClient),
  });
}

/**
 * Movimentos que mexem nos saldos (lançamentos pagos, transferências, ajustes e pagamentos de fatura), no formato
 * `LedgerData` da lib: base da evolução da carteira no mês. Fica sob `accounts` para `invalidateMoney` renovar.
 */
export function useWalletLedger() {
  return useQuery({
    queryKey: [...queryKeys.accounts.all, 'ledger'] as const,
    queryFn: async (): Promise<LedgerData> => {
      const [transactions, transfers, balanceAdjustments, cards] = await Promise.all([
        services.transactions.list({ status: 'paid' }),
        services.accounts.listTransfers(),
        services.accounts.listAdjustments(),
        services.cards.list(),
      ]);
      const invoices = await Promise.all(cards.map((card) => services.cards.listInvoices(card.id)));
      const invoicePayments = invoices.flat().flatMap((invoice) => (invoice.payment ? [invoice.payment] : []));
      return { transactions, transfers, balanceAdjustments, invoicePayments };
    },
  });
}
