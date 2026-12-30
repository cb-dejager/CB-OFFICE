import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

// Reuse one pool across dev-server reloads; the name is Office-specific so a
// co-located app on the same process cannot share (or clobber) it.
const globalForDb = globalThis as typeof globalThis & {
  __officePool?: Pool;
};

export const pool =
  globalForDb.__officePool ??
  new Pool({
    connectionString: databaseUrl,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__officePool = pool;
}

export const db = drizzle(pool);
