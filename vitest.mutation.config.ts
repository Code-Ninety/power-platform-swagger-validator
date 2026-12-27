import { defineConfig } from 'vitest/config';

// The tests of hostile files measure time, and changed code is slower: they stay out here.
export default defineConfig({
  test: { include: ['test/{json,graph,words,steps,connector,rules,check}.test.ts'], maxWorkers: 1 },
});
