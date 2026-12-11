/**
 * Ponto único de acesso aos dados. Os componentes importam daqui (ou, melhor, dos hooks em
 * `@/services/queries`), nunca de `@/mocks`.
 *
 * Fase 2: troque APENAS a linha de `services` abaixo pela implementação Supabase/N8N
 * (ex.: `createApiServices()`), que deve cumprir a interface `Services` de `./types`.
 */
import { createMockServices } from './mock';
import type { Services } from './types';

export const services: Services = createMockServices();

export { resetMockData } from './mock';
export * from './errors';
export type * from './types';
