import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { db } from '@/db';
import { letters, users } from '@/db/schema';

/**
 * pg accepts socket DSNs such as postgresql://user@/office_test?host=/tmp/pgdata,
 * which `new URL` rejects, so we take the pieces we need ourselves.
 */
function dsnParts(raw: string) {
  const match = /^(postgres(?:ql)?):\/\/((?:[^@/]*@)?)([^/?]*)(\/[^?]*)?(?:\?(.*))?$/.exec(raw);
  if (!match) throw new Error('DATABASE_URL is not a postgresql:// URL.');
  const [, scheme, auth, hostPart, pathPart, query] = match;
  const params = new URLSearchParams(query ?? '');
  const socket = params.get('host') ?? '';
  const hostname = hostPart.replace(/:\d+$/, '') || socket;
  const name = (params.get('dbname') ?? pathPart ?? '').replace(/^\//, '');
  return { scheme, auth, hostPart, params, socket, hostname, name };
}

/** The same server, reached through the maintenance database instead. */
function dsnWithDatabase(raw: string, database: string) {
  const { scheme, auth, hostPart, params } = dsnParts(raw);
  params.delete('dbname');
  const query = params.toString();
  return `${scheme}://${auth}${hostPart}/${database}${query ? `?${query}` : ''}`;
}

/**
 * The database the app itself runs against, read straight from the env files
 * `next dev`/`next start` use. A developer's `.env.local` typically points at
 * their working database, which is exactly what this suite must not truncate.
 */
export function configuredAppDatabase(files: string[] = ['.env.local', '.env']): string | null {
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const line = /^[ \t]*DATABASE_URL[ \t]*=[ \t]*(.*)$/m.exec(text);
    if (!line) continue;
    const raw = line[1].trim().replace(/^["']|["']$/g, '');
    if (!raw) continue;
    try {
      return dsnParts(raw).name || null;
    } catch {
      return null;
    }
  }
  return null;
}

let announced = false;

/**
 * The database tests truncate tables, so they must never run against anything
 * but a disposable local database whose name ends in `_test` — the same rule
 * scripts/verify-shipping.ts enforces — and never against the database the app
 * itself is configured to use.
 */
export function requireTestDatabase(envFiles?: string[]): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error(
      'DATABASE_URL is required for the database tests (npm run test:db). Use a disposable local database ending in _test.',
    );
  }
  const { hostname, name } = dsnParts(raw);
  const local =
    ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname) || hostname.startsWith('/');
  if (!local || !/_test$/.test(name)) {
    throw new Error(
      `Refusing to run database tests against ${hostname}/${name}: use a disposable local database whose name ends in _test.`,
    );
  }
  // The name is interpolated into CREATE DATABASE below, so keep it boring.
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`The test database name ${name} must be letters, digits and underscores only.`);
  }
  // office_test ends in _test too, which is not enough: refuse the app's own
  // database, or a stray `npm run test:db` wipes a working environment.
  const appDatabase = configuredAppDatabase(envFiles);
  if (appDatabase && appDatabase === name) {
    throw new Error(
      `Refusing to run database tests against ${name}: that is the database the app itself uses. Point DATABASE_URL at a separate disposable database such as office_it_test.`,
    );
  }
  if (!announced) {
    announced = true;
    console.warn(`Database tests: every table in ${hostname}/${name} will be truncated.`);
  }
  return name;
}

/**
 * Create the database on first run: the gate above already proved it is a
 * disposable local *_test database, so `npm run test:db` should not need a
 * manual createdb step.
 */
async function createTestDatabase() {
  const raw = process.env.DATABASE_URL!;
  const name = requireTestDatabase();
  const probe = new Pool({ connectionString: raw, max: 1 });
  try {
    await probe.query('select 1');
    return;
  } catch (error) {
    if ((error as { code?: string }).code !== '3D000') throw error;
  } finally {
    await probe.end();
  }
  const admin = new Pool({ connectionString: dsnWithDatabase(raw, 'postgres'), max: 1 });
  try {
    await admin.query(`create database "${name}"`);
  } catch (error) {
    // Another instance created it between the probe and this call.
    if ((error as { code?: string }).code !== '42P04') throw error;
  } finally {
    await admin.end();
  }
}

/** Create the database if needed, then apply the same migrations the app does at startup. */
export async function prepareTestDatabase() {
  await createTestDatabase();
  await migrate(db, { migrationsFolder: './drizzle' });
}

/** Empty every public table, leaving drizzle's own migration history alone. */
export async function truncateAll() {
  await db.execute(sql`
    do $$
    declare t text;
    begin
      for t in select tablename from pg_tables where schemaname = 'public' loop
        execute format('truncate table public.%I restart identity cascade', t);
      end loop;
    end
    $$
  `);
}

export async function createUser(overrides: Partial<typeof users.$inferInsert> = {}) {
  const [row] = await db
    .insert(users)
    .values({ email: `user-${crypto.randomUUID()}@example.test`, name: 'J. Jansen', ...overrides })
    .returning();
  return row;
}

/** A letter that passes every print rule, so order tests reach the mode logic. */
export async function createLetter(
  userId: string,
  overrides: Partial<typeof letters.$inferInsert> = {},
) {
  const [row] = await db
    .insert(letters)
    .values({
      userId,
      title: 'Bezwaar',
      subject: 'Bezwaar tegen het besluit',
      body: 'Geachte heer, mevrouw,\n\nIk maak bezwaar tegen het besluit van 1 maart 2026.\n\nMet vriendelijke groet,\nJ. Jansen',
      recipientName: 'Gemeente Voorbeeld',
      recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
      recipientCountry: 'NL',
      senderName: 'J. Jansen',
      senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
      senderCountry: 'NL',
      ...overrides,
    })
    .returning();
  return row;
}

/** Set environment variables for one test and restore whatever was there. */
export async function withEnv<T>(values: Record<string, string>, run: () => Promise<T>): Promise<T> {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    process.env[key] = value;
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

export const LIVE_ENV = {
  APP_ORIGIN: 'https://office.example.test',
  OFFICE_CHECKOUT: 'live',
  STRIPE_SECRET_KEY: 'sk_live_test_only',
  STRIPE_WEBHOOK_SECRET: 'whsec_test_only',
  ADMIN_PASSWORD: 'print-room-secret',
};

export const PREVIEW_ENV = {
  APP_ORIGIN: 'https://office.example.test',
  OFFICE_CHECKOUT: 'preview',
  STRIPE_SECRET_KEY: '',
  STRIPE_WEBHOOK_SECRET: '',
  ADMIN_PASSWORD: '',
};
