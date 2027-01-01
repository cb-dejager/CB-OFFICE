import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * During `next build` the pages are collected before any container or database
 * exists. A build host (Nixpacks, a bare `docker build`, CI) has no
 * DATABASE_URL, and we still want the bundle to compile: the pool is never
 * opened at build time, it is opened on the first request inside the runtime.
 * Only a *missing* URL at runtime is fatal.
 */
const building =
  process.env.NEXT_PHASE === "phase-production-build" ||
  process.env.SKIP_DB_MIGRATIONS === "1";

const databaseUrl =
  process.env.DATABASE_URL ??
  (building ? "postgresql://build:build@127.0.0.1:5432/build_only" : undefined);

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

/**
 * Server-side guard so a single runaway query cannot pin a pool connection.
 * Migrations lift it again: waiting for the migration advisory lock is
 * legitimately unbounded (see src/instrumentation.ts).
 */
export const STATEMENT_TIMEOUT_MS = 20_000;

// Reuse one pool across dev-server reloads; the name is Office-specific so a
// co-located app on the same process cannot share (or clobber) it.
const globalForDb = globalThis as typeof globalThis & {
  __officePool?: Pool;
};

function createPool() {
  const pool = new Pool({
    connectionString: databaseUrl,
    // Without a connection timeout pg waits forever when the database host
    // stops answering (route change, NetBird peer down, failover), so every
    // request — /api/health included — hangs instead of failing.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    max: 10,
    application_name: "collabrains-office",
    statement_timeout: STATEMENT_TIMEOUT_MS,
  });
  // An error on an idle client is an unhandled 'error' event by default, which
  // terminates the process. Log it and let the next request retry.
  pool.on("error", (error) => {
    console.error(
      "Postgres pool error:",
      error instanceof Error ? error.message : String(error),
    );
  });
  return pool;
}

export const pool = globalForDb.__officePool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__officePool = pool;
}

export const db = drizzle(pool);
