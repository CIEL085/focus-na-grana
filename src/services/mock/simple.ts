/** Serviços pequenos: investimentos, dicas, configurações e dados (exportar/importar). */
import type { Investment } from '@/types/entities';
import {
  appDataSchema,
  investmentBaseSchema,
  investmentInputSchema,
  investmentUpdateSchema,
  settingsUpdateSchema,
} from '@/types/schemas';

import { ConflictError, ValidationError } from '../errors';
import type { DataService, InvestmentsService, SettingsService, TipsService } from '../types';
import { readState, run, writeState } from './store';
import { applyPatch, findById, newId, omitKey, parseInput, replaceById, withoutUndefined } from '../shared/util';

/** Na edição, `maturity: null` apaga o vencimento (o create continua sem aceitar null). */
const investmentPatchSchema = investmentUpdateSchema.extend({
  maturity: investmentBaseSchema.shape.maturity.unwrap().nullable().optional(),
  yieldIndex: investmentBaseSchema.shape.yieldIndex.unwrap().nullable().optional(),
  yieldRate: investmentBaseSchema.shape.yieldRate.unwrap().nullable().optional(),
});

function assertMaturity(i: Investment): void {
  if (i.maturity !== undefined && i.maturity < i.date) {
    throw new ValidationError([{ path: 'maturity', message: 'O vencimento não pode ser antes da data da aplicação.' }]);
  }
  if ((i.yieldIndex === undefined) !== (i.yieldRate === undefined)) {
    throw new ValidationError([{ path: 'yieldRate', message: 'Informe o indexador e o percentual juntos.' }]);
  }
}

export function createInvestmentsService(): InvestmentsService {
  return {
    list: () => run(() => [...readState().investments].sort((a, b) => b.currentAmount - a.currentAmount)),

    get: (id) => run(() => findById(readState().investments, id, 'Investimento')),

    create: (input) =>
      run(() => {
        const data = parseInput(investmentInputSchema, input);
        const state = readState();
        const investment: Investment = { id: newId(), ...withoutUndefined(data) };
        assertMaturity(investment);
        writeState({ ...state, investments: [...state.investments, investment] });
        return investment;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(investmentPatchSchema, patch);
        const state = readState();
        let next = applyPatch(findById(state.investments, id, 'Investimento'), data);
        // `null` apaga o campo (vencimento, indexador e percentual)
        for (const key of ['maturity', 'yieldIndex', 'yieldRate'] as const) {
          if (data[key] === null) next = omitKey(next, key);
        }
        assertMaturity(next);
        writeState({ ...state, investments: replaceById(state.investments, next) });
        return next;
      }),

    remove: (id) =>
      run(() => {
        const state = readState();
        findById(state.investments, id, 'Investimento');
        // Meta vinculada precisa de ao menos um investimento: não dá para tirar o último.
        const onlyLink = state.goals.find(
          (g) =>
            g.status !== 'archived' &&
            g.fundingMode === 'linkedInvestments' &&
            g.linkedInvestmentIds?.length === 1 &&
            g.linkedInvestmentIds[0] === id,
        );
        if (onlyLink) {
          throw new ConflictError(
            `A meta "${onlyLink.name}" depende só deste investimento. Vincule outro ou mude a meta antes.`,
          );
        }
        writeState({
          ...state,
          investments: state.investments.filter((i) => i.id !== id),
          // Metas vinculadas deixam de contar este investimento.
          goals: state.goals.map((g) =>
            g.linkedInvestmentIds?.includes(id)
              ? { ...g, linkedInvestmentIds: g.linkedInvestmentIds.filter((x) => x !== id) }
              : g,
          ),
        });
      }),
  };
}

export function createTipsService(): TipsService {
  return {
    list: (filters) =>
      run(() =>
        readState().tips.filter(
          (tip) =>
            (filters?.tag === undefined || tip.tags.includes(filters.tag)) &&
            (filters?.triggerStatus === undefined || tip.triggerStatus === filters.triggerStatus),
        ),
      ),
    get: (id) => run(() => findById(readState().tips, id, 'Dica')),
  };
}

export function createSettingsService(): SettingsService {
  return {
    get: () => run(() => readState().settings),
    update: (patch) =>
      run(() => {
        const data = parseInput(settingsUpdateSchema, patch);
        const state = readState();
        const settings = applyPatch(state.settings, data);
        writeState({ ...state, settings });
        return settings;
      }),
  };
}

/** Mesma mensagem e regra da RPC `import_app_data` do Supabase. */
export const IMPORT_CONFLICT_MESSAGE = 'Sua conta já tem dados. A importação só funciona numa conta vazia.';

export function createDataService(): DataService {
  return {
    exportAll: () => run(readState),
    importAppData: (data) =>
      run(() => {
        // shortcut: só o formato (Zod); não confere se os ids apontam para registros que existem no lote.
        const parsed = parseInput(appDataSchema, data);
        const state = readState();
        if (state.accounts.length > 0 || state.cards.length > 0 || state.transactions.length > 0) {
          throw new ConflictError(IMPORT_CONFLICT_MESSAGE);
        }
        writeState(parsed);
      }),
  };
}
