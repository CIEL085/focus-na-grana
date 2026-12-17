import { debtInputSchema, debtUpdateSchema, payInstallmentInputSchema } from '@/types/schemas';

import { viewTransaction } from '../shared/compute';
import { parseInput, withoutUndefined } from '../shared/util';
import type { DebtsService, PayInstallmentResult } from '../types';
import { COLUMNS, toDebt, toTransaction, type DebtRow, type TransactionRow } from './mappers';
import { requireUuid, rpc, selectById, toColumns, unwrap, type ApiContext } from './util';

/** Chaves do `p_debt`/`p_patch` das RPCs (as colunas da tabela `debts`). */
const toPayload = (data: object): Record<string, unknown> => withoutUndefined(toColumns(data, COLUMNS.debt));

export function createDebtsService(ctx: ApiContext): DebtsService {
  return {
    list: async () =>
      unwrap(await ctx.client.from('debts').select('*'))
        .map((row: DebtRow) => toDebt(row))
        .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR')),

    get: async (id) => toDebt(await selectById<DebtRow>(ctx, 'debts', id, 'Dívida')),

    create: async (input) => {
      const data = parseInput(debtInputSchema, input);
      return toDebt(
        await ctx.write(() => rpc<DebtRow>(ctx, 'create_debt', { p_debt: toPayload(data), p_today: ctx.today() })),
      );
    },

    update: async (id, patch) => {
      const data = parseInput(debtUpdateSchema, patch);
      requireUuid(id, 'Dívida');
      return toDebt(
        await ctx.write(() =>
          rpc<DebtRow>(ctx, 'update_debt', { p_id: id, p_patch: toPayload(data), p_today: ctx.today() }),
        ),
      );
    },

    remove: async (id) => {
      requireUuid(id, 'Dívida');
      await ctx.write(() => rpc<null>(ctx, 'remove_debt', { p_id: id }));
    },

    listInstallments: async (debtId) => {
      await selectById(ctx, 'debts', debtId, 'Dívida', 'id');
      const rows = unwrap(
        await ctx.client
          .from('transactions')
          .select('*, transaction_tags(tag_id)')
          .eq('debt_id', debtId)
          .order('date')
          .order('id'),
      ) as TransactionRow[];
      const empty = { cards: [], invoicePayments: [] }; // parcela de dívida nunca é no crédito
      return rows.map((row) => viewTransaction(empty, toTransaction(row), ctx.today()));
    },

    payInstallment: async (input) => {
      const data = parseInput(payInstallmentInputSchema, input);
      requireUuid(data.debtId, 'Dívida');
      requireUuid(data.accountId, 'Conta');
      const result = await ctx.write(() =>
        rpc<{ debt: DebtRow; transaction: TransactionRow }>(ctx, 'pay_debt_installment', {
          p_debt_id: data.debtId,
          p_account_id: data.accountId,
          p_today: ctx.today(),
        }),
      );
      const empty = { cards: [], invoicePayments: [] };
      return {
        debt: toDebt(result.debt),
        transaction: viewTransaction(empty, toTransaction(result.transaction), ctx.today()),
      } satisfies PayInstallmentResult;
    },
  };
}
