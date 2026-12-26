import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages: projektowe strony leżą pod /<nazwa-repozytorium>/.
// Workflow .github/workflows/deploy.yml ustawia VITE_BASE automatycznie
// na nazwę repozytorium. Lokalnie (npm run dev) działa base = '/'.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
