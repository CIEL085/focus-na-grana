/**
 * Ponto único de acesso aos dados. Os componentes importam daqui (ou, melhor, dos hooks em
 * `@/services/queries`), nunca de `@/mocks`.
 *
 * O modo vem de `VITE_DATA_SOURCE` (`./config`): `api` = Supabase (Fase 2), `mock` = demonstração no `localStorage`.
 * No modo mock o cliente do Supabase nem é criado, então o app abre sem `.env.local`.
 *
 * Utilitários de desenvolvimento/testes do mock (`resetMockData`, `configureMock`) NÃO saem daqui:
 * ficam em `./dev`, fora da API que as telas consomem.
 */
import { createApiServices } from './api';
import { getSupabase } from './api/client';
import { subscribeToApiChanges } from './api/realtime';
import { isApiMode } from './config';
import { createMockServices, subscribeToExternalChanges as subscribeToMockChanges } from './mock';
import type { Services } from './types';

export const services: Services = isApiMode ? createApiServices({ client: getSupabase() }) : createMockServices();

/** Avisa quando os dados mudaram por fora (outra aba). Na API, o Realtime é do agente `sync` (por ora um no-op). */
export const subscribeToExternalChanges: (onChange: () => void) => () => void = isApiMode
  ? subscribeToApiChanges
  : subscribeToMockChanges;

export * from './errors';
export type * from './types';
