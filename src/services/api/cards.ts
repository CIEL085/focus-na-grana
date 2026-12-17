import { NotFoundError } from '../errors';
import { buildInvoice, cardUsage, listInvoices } from '../shared/compute';
import { assertMonth, parseInput } from '../shared/util';
import type { CardsService } from '../types';
import { cardInputSchema, cardUpdateSchema, payInvoiceInputSchema } from '@/types/schemas';
import { COLUMNS, toCard, toInvoicePayment, type CardRow, type InvoicePaymentRow } from './mappers';
import { deleteById, insertOne, requireUuid, rpc, selectById, toColumns, unwrap, type ApiContext } from './util';

const WITH_RULES = '*, card_rules(from_invoice_month, closing_day, due_day)';
const PARTS = ['cards', 'transactions', 'invoicePayments'] as const;

export function createCardsService(ctx: ApiContext): CardsService {
  const findCard = (cardId: string, state: Awaited<ReturnType<ApiContext['load']>>) => {
    const card = state.cards.find((c) => c.id === cardId);
    if (!card) throw new NotFoundError('Cartão');
    return card;
  };

  return {
    list: async () =>
      unwrap(await ctx.client.from('cards').select(WITH_RULES).order('created_at').order('id')).map((row: CardRow) =>
        toCard(row),
      ),

    get: async (id) => toCard(await selectById<CardRow>(ctx, 'cards', id, 'Cartão', WITH_RULES)),

    create: async (input) => {
      const data = parseInput(cardInputSchema, input);
      return toCard(await insertOne<CardRow>(ctx, 'cards', toColumns(data, COLUMNS.card)));
    },

    update: async (id, patch) => {
      const data = parseInput(cardUpdateSchema, patch);
      requireUuid(id, 'Cartão');
      const row = await ctx.write(() =>
        rpc<CardRow>(ctx, 'update_card', {
          p_id: id,
          p_patch: toColumns(data, COLUMNS.card),
          p_today: ctx.today(),
        }),
      );
      return toCard(row);
    },

    remove: (id) => deleteById(ctx, 'cards', id, 'Cartão'),

    listWithUsage: async () => {
      const state = await ctx.load(PARTS);
      return state.cards.map((card) => cardUsage(state, card, ctx.today()));
    },

    getInvoice: async (cardId, month) => {
      assertMonth(month);
      const state = await ctx.load(PARTS);
      return buildInvoice(state, findCard(cardId, state), month, ctx.today());
    },

    listInvoices: async (cardId) => {
      const state = await ctx.load(PARTS);
      return listInvoices(state, findCard(cardId, state), ctx.today());
    },

    payInvoice: async (input) => {
      const data = parseInput(payInvoiceInputSchema, input);
      requireUuid(data.cardId, 'Cartão');
      requireUuid(data.accountId, 'Conta');
      const row = await ctx.write(() =>
        rpc<InvoicePaymentRow>(ctx, 'pay_invoice', {
          p_card_id: data.cardId,
          p_invoice_month: data.invoiceMonth,
          p_account_id: data.accountId,
          p_date: data.date ?? ctx.today(),
          p_expected_amount: data.expectedAmount ?? null,
          p_today: ctx.today(),
        }),
      );
      return toInvoicePayment(row);
    },
  };
}
