import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    maxWorkers: 2,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // bin.ts only joins the command to the process: covered by `npm run smoke`.
      // The page needs a browser: covered by `npm run test:page`.
      exclude: ['src/bin.ts', 'src/page/**'],
      reporter: ['text'],
      thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
    },
  },
});
