import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'tools/look/**/*.test.ts', 'tools/ops/**/*.test.ts', 'tools/trailer/**/*.test.ts'],
    environment: 'node',
  },
});
