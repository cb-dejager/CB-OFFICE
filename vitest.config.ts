import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Same alias as tsconfig.json, so tests import application modules verbatim.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The database suite needs a real PostgreSQL server and truncates tables, so
    // it runs under vitest.db.config.ts (`npm run test:db`) instead.
    exclude: ['tests/db/**', '**/node_modules/**'],
    // Several modules import src/db at module scope, which builds a pool from
    // DATABASE_URL. Connections are lazy, so a placeholder keeps unit tests
    // offline while still failing loudly if anything actually queries.
    env: { DATABASE_URL: 'postgresql://unit:unit@127.0.0.1:5432/unit_test' },
  },
});
