import { execFileSync } from "node:child_process";
import { Pool } from "pg";
import type { FullConfig } from "@playwright/test";

const DB_TABLES = [
  "mail_scan_events",
  "mail_items",
  "mail_barcode_counters",
  "admin_sessions",
  "communication_email_outbox",
  "email_leads",
  "marketing_campaigns",
  "sessions",
  "notifications",
  "deadlines",
  "stripe_credit_grants",
  "order_documents",
  "orders",
  "guest_order_drafts",
  "guest_order_sessions",
  "letters",
  "contacts",
  "client_profiles",
  "personal_profiles",
  "users",
  "system_settings",
];

export function validateLocalTestDatabaseUrl(connectionString: string): string {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("Refusing test database URL: expected a valid PostgreSQL URL.");
  }
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  // node-postgres lets URI query parameters override the URL authority. Reject those
  // routing options so a localhost-looking URL cannot redirect tests to another host.
  const routingOverrides = ["host", "hostaddr", "service", "servicefile"];
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "::1"].includes(url.hostname) ||
    routingOverrides.some((key) => url.searchParams.has(key)) ||
    !databaseName.endsWith("_test")
  ) {
    throw new Error("Refusing test DB: URL must target localhost, must not override connection routing, and database name must end in _test.");
  }
  return connectionString;
}

export function testDatabaseUrl(): string {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error("Set TEST_DATABASE_URL to a dedicated local PostAI test database (database name must end in _test).");
  }
  return validateLocalTestDatabaseUrl(connectionString);
}

async function clearSyntheticData(connectionString: string) {
  const pool = new Pool({ connectionString });
  try {
    await pool.query(`TRUNCATE TABLE ${DB_TABLES.map((name) => `"${name}"`).join(", ")} RESTART IDENTITY CASCADE`);
  } finally {
    await pool.end();
  }
}

export default async function globalSetup(_config: FullConfig) {
  const connectionString = testDatabaseUrl();
  const env = { ...process.env, DATABASE_URL: connectionString };
  execFileSync("npm", ["run", "db:migrate"], { env, stdio: "inherit" });
  await clearSyntheticData(connectionString);
  execFileSync("npx", ["tsx", "tests/seed-demo.ts"], { env, stdio: "inherit" });
}

export async function globalTeardown() {
  const connectionString = testDatabaseUrl();
  await clearSyntheticData(connectionString);
}
