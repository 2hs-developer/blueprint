import { defineConfig } from 'vitest/config';

// Every test file starts its own in-process PostgreSQL and applies all
// migrations and the seed. That takes a second or two alone, but well over
// the default 10 s when the whole monorepo is checked in parallel.
export default defineConfig({
  test: {
    hookTimeout: 120_000,
    testTimeout: 60_000,
  },
});
