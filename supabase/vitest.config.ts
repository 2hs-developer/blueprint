import { defineConfig } from 'vitest/config';

// Each test file boots an in-process PostgreSQL with every migration. That
// takes a few seconds alone and longer while the whole repository is checked.
export default defineConfig({ test: { hookTimeout: 60_000, testTimeout: 30_000 } });
