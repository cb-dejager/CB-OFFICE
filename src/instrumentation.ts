let migration: Promise<void> | undefined;

async function migrateDatabase() {
  const [migrator, drizzleOrm, postgres, database] = await Promise.all([
    import('drizzle-orm/node-postgres/migrator'),
    import('drizzle-orm'),
    import('drizzle-orm/node-postgres'),
    import('@/db'),
  ]);
  const { migrate } = migrator;
  const { sql } = drizzleOrm;
  const { drizzle } = postgres;
  const { pool, STATEMENT_TIMEOUT_MS } = database;
  // Hold a single dedicated connection across the advisory lock, schema check and migrations.
  const client = await pool.connect();
  const startup = drizzle(client);
  const lockId = 731904;
  let releaseFailed = false;
  try {
    // The pool sets statement_timeout, but this connection may block on the
    // advisory lock for as long as another replica's migration takes.
    await startup.execute(sql`select set_config('statement_timeout', '0', false)`);
    await startup.execute(sql`select pg_advisory_lock(${lockId})`);
    // CB-OFFICE/PostAI uses different public.orders and migration history. Never upgrade that schema here.
    const result = await startup.execute<{ incompatible: boolean }>(sql`
      select exists (
        select 1 from (values ('orders', 'checkout_mode'), ('users', 'is_demo')) as required(tbl, col)
        where to_regclass('public.' || required.tbl) is not null
          and not exists (select 1 from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = required.tbl and c.column_name = required.col)
      ) as incompatible
    `);
    if (result.rows[0]?.incompatible !== false) {
      throw new Error('Incompatible schema: use a dedicated CollaBrains Office database, not PostAI.');
    }
    await migrate(startup, { migrationsFolder: './drizzle' });
  } finally {
    await startup.execute(sql`select pg_advisory_unlock(${lockId})`).catch(() => {
      releaseFailed = true;
    });
    // Never hand a connection back to the pool with the guard disabled.
    await startup
      .execute(sql`select set_config('statement_timeout', ${String(STATEMENT_TIMEOUT_MS)}, false)`)
      .catch(() => {
        releaseFailed = true;
      });
    client.release(releaseFailed);
  }
}

export async function register() {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.SKIP_DB_MIGRATIONS === '1'
  )
    return;
  migration ??= migrateDatabase();
  await migration;
}
