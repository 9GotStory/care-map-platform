import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src/client'),
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  test: {
    name: 'client',
    environment: 'jsdom',
    globals: true,
    include: ['src/client/**/*.test.{ts,tsx}', 'src/shared/**/*.test.ts'],
    setupFiles: ['src/client/test/setup.ts'],
    // The default, 5 seconds, runs out on a busy machine (9GotStory/care-map#276). Well above
    // how long one `findBy…` waits, which src/client/test/setup.ts sets.
    testTimeout: 30_000,
  },
});
