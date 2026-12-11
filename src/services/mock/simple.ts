/** Serviços pequenos: investimentos, dicas e configurações. */
import type { Investment } from '@/types/entities';
import { investmentInputSchema, investmentUpdateSchema, settingsUpdateSchema } from '@/types/schemas';

import { ConflictError } from '../errors';
import type { InvestmentsService, SettingsService, TipsService } from '../types';
import { readState, run, writeState } from './store';
import { applyPatch, findById, newId, parseInput, replaceById, withoutUndefined } from './util';

export function createInvestmentsService(): InvestmentsService {
  return {
    list: () => run(() => [...readState().investments].sort((a, b) => b.currentAmount - a.currentAmount)),

    get: (id) => run(() => findById(readState().investments, id, 'Investimento')),

    create: (input) =>
      run(() => {
        const data = parseInput(investmentInputSchema, input);
        const state = readState();
        const investment: Investment = { id: newId(), ...withoutUndefined(data) };
        writeState({ ...state, investments: [...state.investments, investment] });
        return investment;
      }),

    update: (id, patch) =>
      run(() => {
        const data = parseInput(investmentUpdateSchema, patch);
        const state = readState();
        const next = applyPatch(findById(state.investments, id, 'Investimento'), data);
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
