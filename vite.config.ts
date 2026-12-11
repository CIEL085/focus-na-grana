import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // Bibliotecas em pedaços próprios: o cache do navegador sobrevive às mudanças do app.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[/\\](react|react-dom|scheduler|react-router)[/\\]/ },
            { name: 'motion', test: /node_modules[/\\](motion|framer-motion|motion-dom|motion-utils)[/\\]/ },
            { name: 'radix', test: /node_modules[/\\](radix-ui|@radix-ui)[/\\]/ },
            { name: 'charts', test: /node_modules[/\\](recharts|d3-[^/\\]+|victory-vendor)[/\\]/ },
            { name: 'vendor', test: /node_modules/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
