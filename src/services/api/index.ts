/**
 * Implementação da Fase 2: dados no Supabase (REST + RPCs), com RLS por pessoa. Mesmo contrato do mock
 * (`src/services/mock`); relatórios, faturas e progresso de metas são calculados com `src/lib` sobre o retrato dos dados.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { todayISO } from '@/lib/dates';
import type { AppData, IsoDate } from '@/types/entities';

import type { Services } from '../types';
import { createAccountsService } from './accounts';
import { createApiAutomationsService } from './automations';
import { createCardsService } from './cards';
import { createCategoriesService, createTagsService } from './categories';
import { createDebtsService } from './debts';
import { createGoalsService } from './goals';
import { createReportsService } from './reports';
import { createDataService, createInvestmentsService, createSettingsService, createTipsService } from './simple';
import { loadSnapshot, type SnapshotPart } from './snapshot';
import { createTransactionsService } from './transactions';
import type { ApiContext } from './util';

export interface ApiServicesOptions {
  client: SupabaseClient;
  /** Relógio injetável ("hoje" em `YYYY-MM-DD`); o padrão é o dia no fuso do app. */
  today?: () => IsoDate;
}

export function createApiServices({ client, today = todayISO }: ApiServicesOptions): Services {
  // Leituras iguais e simultâneas (a tela dispara várias de uma vez) dividem a mesma consulta; qualquer gravação
  // zera isso para a próxima leitura já ver o que foi gravado.
  let inflight = new Map<string, Promise<AppData>>();
  const ctx: ApiContext = {
    client,
    today,
    load: (parts?: readonly SnapshotPart[]) => {
      const key = parts === undefined ? '*' : [...parts].sort().join(',');
      const cached = inflight.get(key);
      if (cached) return cached;
      const promise = loadSnapshot(client, parts).finally(() => {
        if (inflight.get(key) === promise) inflight.delete(key);
      });
      inflight.set(key, promise);
      return promise;
    },
    write: async (operation) => {
      try {
        return await operation();
      } finally {
        inflight = new Map();
      }
    },
  };
  return {
    accounts: createAccountsService(ctx),
    cards: createCardsService(ctx),
    categories: createCategoriesService(ctx),
    tags: createTagsService(ctx),
    transactions: createTransactionsService(ctx),
    debts: createDebtsService(ctx),
    investments: createInvestmentsService(ctx),
    goals: createGoalsService(ctx),
    tips: createTipsService(ctx),
    settings: createSettingsService(ctx),
    reports: createReportsService(ctx),
    data: createDataService(ctx),
    automations: createApiAutomationsService(client),
  };
}

export { toServiceError } from './errors';
export { subscribeToApiChanges } from './realtime';
