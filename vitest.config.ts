import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    maxWorkers: 2,
    // GitHub's machines are several times slower than a new laptop.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // bin.ts only joins the command to the process: covered by `npm run smoke`.
      // The page needs a browser: covered by `npm run test:page`.
      exclude: ['src/bin.ts', 'src/page/**'],
      reporter: ['text'],
      thresholds: { lines: 97, branches: 97, functions: 97, statements: 97 },
    },
  },
});
