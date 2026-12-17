import { defineConfig } from 'vitest/config';

import base from './vite.config.ts';

/**
 * Testes contra o Supabase (`npm run test:db`). Fora do `npm test`: aqui entram só os `*.db.spec.ts`.
 * Um arquivo por vez e sem paralelismo: todos usam a mesma pessoa de teste.
 * (Não usa `mergeConfig`: ele concatenaria o `include` do `npm test` com o deste.)
 */
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['src/**/*.db.spec.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
