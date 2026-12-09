import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'architecture',
    environment: 'node',
    include: ['scripts/architecture/**/*.test.ts'],
  },
});
