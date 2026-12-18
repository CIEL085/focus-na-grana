import type { Services } from '../types';
import { createAccountsService } from './accounts';
import { createAutomationsService } from './automations';
import { createCardsService } from './cards';
import { createCategoriesService, createTagsService } from './categories';
import { createDebtsService } from './debts';
import { createGoalsService } from './goals';
import { createReportsService } from './reports';
import { createDataService, createInvestmentsService, createSettingsService, createTipsService } from './simple';
import { createTransactionsService } from './transactions';

/** Implementação da Fase 1: dados fictícios persistidos em `localStorage["fng-data-v1"]`. */
export function createMockServices(): Services {
  return {
    accounts: createAccountsService(),
    cards: createCardsService(),
    categories: createCategoriesService(),
    tags: createTagsService(),
    transactions: createTransactionsService(),
    debts: createDebtsService(),
    investments: createInvestmentsService(),
    goals: createGoalsService(),
    tips: createTipsService(),
    settings: createSettingsService(),
    reports: createReportsService(),
    data: createDataService(),
    automations: createAutomationsService(),
  };
}

export { resetMockAutomations } from './automations';
export { configureMock, resetMockData, STORAGE_KEY, subscribeToExternalChanges } from './store';
