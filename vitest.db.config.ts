import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Same lookup order as scripts/preflight.mjs. src/db reads DATABASE_URL at
// import time, so it has to be present before any test module loads — and
// tests/db/support.ts refuses to touch anything that is not a local *_test DB.
loadEnv({ path: '.env.local', quiet: true });
loadEnv({ path: '.env', quiet: true });

/**
 * Database tests. They migrate and truncate a real PostgreSQL database, so
 * they run separately from `npm test` and require DATABASE_URL to point at a
 * disposable local database whose name ends in `_test` (see tests/db/support.ts).
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/db/**/*.test.ts'],
    // One database, one writer: files run in sequence.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
