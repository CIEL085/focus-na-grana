import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

/** Testes de SQL (PGlite). Rodam com `npm run test:sql`; o `npm test` normal só olha `src/`. */
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  test: {
    include: ['supabase/tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
