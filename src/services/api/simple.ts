/** Serviços pequenos: investimentos, dicas, configurações e dados (exportar/importar). */
import {
  appDataSchema,
  investmentBaseSchema,
  investmentInputSchema,
  investmentUpdateSchema,
  settingsUpdateSchema,
} from '@/types/schemas';

import { NotFoundError } from '../errors';
import { parseInput } from '../shared/util';
import type { DataService, InvestmentsService, SettingsService, TipsService } from '../types';
import { COLUMNS, toInvestment, toSettings, toTip, type InvestmentRow, type ProfileRow, type TipRow } from './mappers';
import { deleteById, insertOne, rpc, selectById, toColumns, unwrap, updateById, type ApiContext } from './util';

/** Na edição, `null` apaga vencimento, indexador e percentual (o create não aceita `null`). */
const investmentPatchSchema = investmentUpdateSchema.extend({
  maturity: investmentBaseSchema.shape.maturity.unwrap().nullable().optional(),
  yieldIndex: investmentBaseSchema.shape.yieldIndex.unwrap().nullable().optional(),
  yieldRate: investmentBaseSchema.shape.yieldRate.unwrap().nullable().optional(),
});

export function createInvestmentsService(ctx: ApiContext): InvestmentsService {
  return {
    list: async () =>
      unwrap(
        await ctx.client.from('investments').select('*').order('current_amount', { ascending: false }).order('id'),
      ).map((row: InvestmentRow) => toInvestment(row)),

    get: async (id) => toInvestment(await selectById<InvestmentRow>(ctx, 'investments', id, 'Investimento')),

    create: async (input) => {
      const data = parseInput(investmentInputSchema, input);
      return toInvestment(await insertOne<InvestmentRow>(ctx, 'investments', toColumns(data, COLUMNS.investment)));
    },

    update: async (id, patch) => {
      const data = parseInput(investmentPatchSchema, patch);
      return toInvestment(
        await updateById<InvestmentRow>(ctx, 'investments', id, toColumns(data, COLUMNS.investment), 'Investimento'),
      );
    },

    // A regra "meta vinculada precisa de ao menos um investimento" é um gatilho do banco (P0C01).
    remove: (id) => deleteById(ctx, 'investments', id, 'Investimento'),
  };
}

export function createTipsService(ctx: ApiContext): TipsService {
  return {
    list: async (filters) => {
      let query = ctx.client.from('tips').select('*');
      if (filters?.tag !== undefined) query = query.contains('tags', [filters.tag]);
      if (filters?.triggerStatus !== undefined) query = query.eq('trigger_status', filters.triggerStatus);
      return unwrap(await query.order('id')).map((row: TipRow) => toTip(row));
    },

    get: async (id) => toTip(await selectById<TipRow>(ctx, 'tips', id, 'Dica')),
  };
}

export function createSettingsService(ctx: ApiContext): SettingsService {
  const read = async () => {
    const row = unwrap(await ctx.client.from('profiles').select('*').maybeSingle()) as ProfileRow | null;
    if (!row) throw new NotFoundError('Configurações');
    return toSettings(row);
  };

  return {
    get: read,

    update: async (patch) => {
      const data = parseInput(settingsUpdateSchema, patch);
      const columns = toColumns(data, COLUMNS.settings);
      if (Object.keys(columns).length === 0) return read();
      // A RLS só deixa ver/gravar a própria linha de `profiles`; o `eq` é só porque o PostgREST exige um filtro.
      const { data: session } = await ctx.client.auth.getSession();
      const uid = session.session?.user.id;
      if (uid === undefined) throw new NotFoundError('Configurações');
      return ctx.write(async () => {
        const row = unwrap(
          await ctx.client.from('profiles').update(columns).eq('id', uid).select('*').maybeSingle(),
        ) as ProfileRow | null;
        if (!row) throw new NotFoundError('Configurações');
        return toSettings(row);
      });
    },
  };
}

export function createDataService(ctx: ApiContext): DataService {
  return {
    exportAll: () => ctx.load(),

    importAppData: async (data) => {
      // Valida o formato antes de ir ao banco (mesma mensagem do mock); a RPC valida de novo e confere a conta vazia.
      const parsed = parseInput(appDataSchema, data);
      await ctx.write(() => rpc<unknown>(ctx, 'import_app_data', { p_payload: parsed }));
    },
  };
}
