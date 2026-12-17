import { isCreditTransaction } from '@/lib/invoices';
import type { Transaction } from '@/types/entities';
import {
  markPaidInputSchema,
  transactionInputSchema,
  transactionUpdateSchema,
  type TransactionInput,
} from '@/types/schemas';

import { NotFoundError } from '../errors';
import { listTransactions, viewTransaction } from '../shared/compute';
import { parseInput, withoutUndefined } from '../shared/util';
import type { TransactionsService } from '../types';
import { toTransaction, type TransactionRow } from './mappers';
import { requireUuid, rpc, selectById, type ApiContext } from './util';

const WITH_TAGS = '*, transaction_tags(tag_id)';

type Parsed = ReturnType<typeof transactionInputSchema.parse>;

/**
 * Item de `create_transactions`. O status padrão (pago se for débito/pix/dinheiro com data até hoje e conta) é decidido
 * aqui, com o "hoje" do app, e vai sempre explícito: assim o banco não depende da data do servidor.
 */
function toItem(data: Parsed, today: string): Record<string, unknown> {
  const isCredit = data.paymentMethod === 'credit';
  const status = isCredit
    ? undefined
    : (data.status ?? (data.date <= today && data.accountId !== undefined ? 'paid' : 'pending'));
  return withoutUndefined({
    kind: data.kind,
    amount: data.amount,
    date: data.date,
    description: data.description,
    category_id: data.categoryId,
    payment_method: data.paymentMethod,
    account_id: data.accountId,
    card_id: data.cardId,
    tag_ids: data.tagIds,
    installments: data.installments,
    recurrence_frequency: data.recurrence?.frequency,
    recurrence_end_date: data.recurrence?.endDate,
    status,
    debt_id: data.debtId,
  });
}

export function createTransactionsService(ctx: ApiContext): TransactionsService {
  /** O status efetivo de um lançamento recém-lido depende das faturas pagas; só vai buscá-las se houver crédito. */
  const viewAll = async (rows: TransactionRow[]): Promise<Transaction[]> => {
    const transactions = rows.map(toTransaction);
    const state = transactions.some(isCreditTransaction)
      ? await ctx.load(['cards', 'invoicePayments'])
      : { cards: [], invoicePayments: [] };
    return transactions.map((t) => viewTransaction(state, t, ctx.today()));
  };
  const viewOne = async (row: TransactionRow): Promise<Transaction> => {
    const [tx] = await viewAll([row]);
    if (!tx) throw new NotFoundError('Lançamento');
    return tx;
  };

  const createItems = async (inputs: TransactionInput[]): Promise<Transaction[]> => {
    const today = ctx.today();
    const items = inputs.map((input) => toItem(parseInput(transactionInputSchema, input), today));
    if (items.length === 0) return [];
    const rows = await ctx.write(() => rpc<TransactionRow[]>(ctx, 'create_transactions', { p_items: items }));
    return viewAll(rows);
  };

  return {
    list: async (filters = {}) => {
      const state = await ctx.load(['transactions', 'tags', 'cards', 'invoicePayments', 'settings']);
      return listTransactions(state, filters, ctx.today());
    },

    get: async (id) => viewOne(await selectById<TransactionRow>(ctx, 'transactions', id, 'Lançamento', WITH_TAGS)),

    create: (input) => createItems([input]),

    createMany: (inputs) => createItems(inputs),

    update: async (id, patch) => {
      const data = parseInput(transactionUpdateSchema, patch);
      requireUuid(id, 'Lançamento');
      const row = await ctx.write(() =>
        rpc<TransactionRow>(ctx, 'update_transaction', {
          p_id: id,
          p_patch: withoutUndefined({
            kind: data.kind,
            amount: data.amount,
            date: data.date,
            description: data.description,
            category_id: data.categoryId,
            tag_ids: data.tagIds,
            payment_method: data.paymentMethod,
            account_id: data.accountId, // null tira a conta; ausente não mexe
            card_id: data.cardId,
            recurrence_frequency: data.recurrence?.frequency,
            recurrence_end_date: data.recurrence?.endDate,
            status: data.status,
            debt_id: data.debtId,
          }),
        }),
      );
      return viewOne(row);
    },

    remove: async (id, options) => {
      requireUuid(id, 'Lançamento');
      await ctx.write(() =>
        rpc<null>(ctx, 'remove_transaction', { p_id: id, p_whole_purchase: options?.wholePurchase === true }),
      );
    },

    markPaid: async (id, input) => {
      const data = parseInput(markPaidInputSchema, input ?? {});
      requireUuid(id, 'Lançamento');
      if (data.accountId !== undefined) requireUuid(data.accountId, 'Conta');
      const row = await ctx.write(() =>
        rpc<TransactionRow>(ctx, 'mark_transaction_paid', { p_id: id, p_account_id: data.accountId ?? null }),
      );
      return viewOne(row);
    },

    markPending: async (id) => {
      requireUuid(id, 'Lançamento');
      return viewOne(await ctx.write(() => rpc<TransactionRow>(ctx, 'mark_transaction_pending', { p_id: id })));
    },
  };
}
