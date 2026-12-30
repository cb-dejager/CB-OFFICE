import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { configuredAppDatabase, requireTestDatabase, withEnv } from './db/support';

/**
 * The database suite truncates every table it can see, so the guard in
 * tests/db/support.ts is the only thing standing between a mistyped
 * DATABASE_URL and a real workspace. It is cheap to test and expensive to get
 * wrong, so it gets its own tests.
 */
describe('database test guard', () => {
  it('refuses to run without a DATABASE_URL', async () => {
    await withEnv({ DATABASE_URL: '' }, async () => {
      delete process.env.DATABASE_URL;
      expect(() => requireTestDatabase()).toThrow(/DATABASE_URL is required/);
    });
  });

  it('refuses anything that is not a postgresql URL', async () => {
    await withEnv({ DATABASE_URL: 'mysql://root@127.0.0.1/office_test' }, async () => {
      expect(() => requireTestDatabase()).toThrow(/not a postgresql/);
    });
  });

  it('refuses a database that is not on this machine', async () => {
    await withEnv({ DATABASE_URL: 'postgresql://u:p@db.example.com:5432/office_test' }, async () => {
      expect(() => requireTestDatabase()).toThrow(/Refusing to run/);
    });
  });

  it('refuses a local database whose name does not end in _test', async () => {
    await withEnv({ DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/office' }, async () => {
      expect(() => requireTestDatabase()).toThrow(/Refusing to run/);
    });
  });

  it('refuses a name it cannot safely put in CREATE DATABASE', async () => {
    await withEnv({ DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/office-it_test' }, async () => {
      expect(() => requireTestDatabase()).toThrow(/letters, digits and underscores/);
    });
  });

  it('refuses the database the app itself is configured to use', async () => {
    // The realistic accident: .env.local holds the working database, which also
    // happens to end in _test (office_test), and a stray `npm run test:db`
    // truncates it. The guard has to compare against the env file, not just the name.
    const dir = mkdtempSync(join(tmpdir(), 'office-db-guard-'));
    const envFile = join(dir, '.env.local');
    writeFileSync(envFile, 'APP_ORIGIN=http://localhost:3000\nDATABASE_URL=postgresql://postgres@127.0.0.1:5432/office_test\n');
    await withEnv({ DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/office_test' }, async () => {
      expect(configuredAppDatabase([envFile])).toBe('office_test');
      expect(() => requireTestDatabase([envFile])).toThrow(/that is the database the app itself uses/);
    });
    // A separate database is still fine, however the env file is configured.
    await withEnv({ DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/office_it_test' }, async () => {
      expect(requireTestDatabase([envFile])).toBe('office_it_test');
    });
  });

  it('accepts a disposable local database over TCP and over a socket', async () => {
    await withEnv({ DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/office_it_test' }, async () => {
      expect(requireTestDatabase()).toBe('office_it_test');
    });
    await withEnv({ DATABASE_URL: 'postgresql://postgres@/office_it_test?host=/tmp/pgdata' }, async () => {
      expect(requireTestDatabase()).toBe('office_it_test');
    });
  });
});
