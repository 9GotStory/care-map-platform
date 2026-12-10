import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'workflow',
    environment: 'node',
    include: ['scripts/workflow/**/*.test.ts'],
  },
});
