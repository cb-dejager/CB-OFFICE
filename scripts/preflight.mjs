// Deployment preflight: catch wrong Dokploy settings before a live rollout.
// Usage: node scripts/preflight.mjs   (reads .env.local, then .env, then process.env)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

loadEnv({ path: '.env.local', quiet: true });
loadEnv({ path: '.env', quiet: true });

const report = [];
const fail = (name, detail) => report.push(['FAIL', name, detail]);
const warn = (name, detail) => report.push(['WARN', name, detail]);
const ok = (name, detail = '') => report.push(['OK', name, detail]);
const env = (key) => (process.env[key] ?? '').trim();
const E164 = /^\+[1-9]\d{6,14}$/;

// --- Public origin and passkeys -------------------------------------------------
const origin = env('APP_ORIGIN');
const rpID = env('WEBAUTHN_RP_ID');
if (!origin) fail('APP_ORIGIN', 'Set the exact public HTTPS base URL, e.g. https://office.example.nl');
else {
  try {
    const url = new URL(origin);
    if (url.origin !== origin || url.pathname !== '/') fail('APP_ORIGIN', 'Must be a bare origin without path, query or trailing slash');
    else if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) fail('APP_ORIGIN', 'Passkeys require HTTPS outside localhost');
    else ok('APP_ORIGIN', origin);
    if (!rpID) fail('WEBAUTHN_RP_ID', `Set it to ${url.hostname} and keep it stable; changing it invalidates passkeys`);
    else if (rpID !== url.hostname) fail('WEBAUTHN_RP_ID', `Expected ${url.hostname}, got ${rpID} — passkeys will fail`);
    else ok('WEBAUTHN_RP_ID', rpID);
  } catch {
    fail('APP_ORIGIN', 'Not a valid absolute URL');
  }
}

// --- Database and compose -------------------------------------------------------
const dbUrl = env('DATABASE_URL');
if (!dbUrl) fail('DATABASE_URL', 'Required for every request and for migrations');
else {
  try {
    const parsed = new URL(dbUrl);
    const remote = !['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname);
    if (remote && parsed.protocol === 'http:') warn('DATABASE_URL', 'Remote database over plain TCP; prefer TLS or a private network');
    ok('DATABASE_URL', `${parsed.hostname}${parsed.pathname}`);
  } catch {
    fail('DATABASE_URL', 'Not a valid PostgreSQL URL');
  }
}
const password = env('POSTGRES_PASSWORD');
if (!password) warn('POSTGRES_PASSWORD', 'Required by compose.yaml when starting the bundled database');
else if (password.length < 16 || ['replace-with-a-long-random-password', 'postgres', 'password'].includes(password.toLowerCase()))
  fail('POSTGRES_PASSWORD', 'Too short or still a placeholder');

// --- Checkout, payments, mail, AI ----------------------------------------------
const checkout = env('OFFICE_CHECKOUT') || 'preview';
if (!['preview', 'test', 'live'].includes(checkout)) fail('OFFICE_CHECKOUT', `Unknown mode "${checkout}"`);
else ok('OFFICE_CHECKOUT', checkout);
if (checkout === 'live') {
  if (!/^https:\/\//.test(origin)) fail('live checkout', 'APP_ORIGIN must be HTTPS');
  if (!/^s?k_(test|live)_/.test(env('STRIPE_SECRET_KEY'))) fail('live checkout', 'STRIPE_SECRET_KEY missing or not a Stripe key');
  if (!/^whsec_\S+$/.test(env('STRIPE_WEBHOOK_SECRET'))) fail('live checkout', 'STRIPE_WEBHOOK_SECRET missing — payments cannot be confirmed');
  if (!env('ADMIN_PASSWORD') && !env('ADMIN_PASSWORD_HASH') && !env('PREVIEW_ADMIN_HASH')) fail('live checkout', 'No print-room credential configured');
}
const smtpHost = env('SMTP_HOST'), smtpUser = env('SMTP_USER'), smtpPass = env('SMTP_PASS');
if (!smtpHost && (smtpUser || smtpPass)) fail('SMTP', 'SMTP_USER/SMTP_PASS set without SMTP_HOST');
if (smtpUser && !smtpPass) fail('SMTP', 'SMTP_USER set without SMTP_PASS');
if (smtpHost && !env('MAIL_FROM')) fail('SMTP', 'MAIL_FROM missing');
if (smtpHost && env('MAIL_FROM')) {
  ok('SMTP', `${smtpHost}:${env('SMTP_PORT') || 587}`);
  if (!env('CRON_SECRET') || env('CRON_SECRET').length < 24) warn('CRON_SECRET', 'Set a random 24+ character secret so deferred order emails can retry');
}
if (!smtpHost) warn('SMTP', 'No mail configured: payment and shipping emails stay queued');
if (env('OPENAI_API_KEY')) ok('OPENAI', env('OPENAI_MODEL') || 'gpt-4o (default)');
else warn('OPENAI', 'AI letter drafting runs in labelled example mode');

// --- Prepared business channels -------------------------------------------------
for (const key of ['OFFICE_PHONE', 'OFFICE_WHATSAPP']) {
  const value = env(key);
  if (value && !E164.test(value)) fail(key, 'Use international format with a leading +, e.g. +49123456789');
  else if (value) ok(key, value);
}
const relay = env('BRAINI_RELAY_TOKEN');
if (relay && relay.length < 32) fail('BRAINI_RELAY_TOKEN', 'Use at least 32 characters');
else if (relay) ok('BRAINI_RELAY_TOKEN', 'enabled for the private n8n adapter');
if (env('DEUTSCHE_POST_PARTNERSHIP_CONFIRMED') === 'true')
  warn('partnership claim', 'Enabled — only keep this while the formal Deutsche Post collaboration is current');

// --- Runtime files --------------------------------------------------------------
for (const file of [
  'public/brand/globe.webp', 'public/brand/coastlines.png', 'public/brand/office-nl.jpg',
  'public/brand/office-de.jpg', 'public/languages/nld.traineddata.gz', 'public/languages/deu.traineddata.gz',
  'public/brand/type/Allura-Regular.ttf', 'drizzle/0001_office_feedback.sql',
]) (existsSync(file) && readFileSync(file).length ? ok : fail)('asset', `${file} ${existsSync(file) ? '' : 'is missing'}`);
// In the runner image server.js sits at the root; in a workspace it is .next/standalone/server.js.
if (existsSync('server.js') || existsSync('.next/standalone/server.js')) ok('build output', existsSync('server.js') ? 'standalone image layout' : '.next/standalone');
else warn('build output', 'not built yet — run npm run build before packaging for Dokploy');

// --- Database migration status --------------------------------------------------
if (dbUrl) {
  const client = new pg.Client({ connectionString: dbUrl, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    const incompatible = await client.query(`
      select exists (
        select 1 from (values ('orders','checkout_mode'), ('users','is_demo')) as required(tbl, col)
        where to_regclass('public.' || required.tbl) is not null
          and not exists (select 1 from information_schema.columns c
            where c.table_schema='public' and c.table_name=required.tbl and c.column_name=required.col)
      ) as incompatible`);
    if (incompatible.rows[0].incompatible) fail('database schema', 'This looks like the PostAI/CB-OFFICE schema. Office needs its own dedicated database.');
    else {
      const table = await client.query(`select to_regclass('public.__drizzle_migrations') as t`);
      const applied = table.rows[0].t
        ? (await client.query('select count(*)::int as n from public.__drizzle_migrations')).rows[0].n
        : 0;
      const available = readdirSync('drizzle').filter((f) => /^\d{4}_.*\.sql$/.test(f)).length;
      if (applied === available) ok('database migrations', `${applied}/${available} applied`);
      else if (applied > available) fail('database migrations', `${applied} applied but only ${available} in repo — wrong branch or database`);
      else warn('database migrations', `${applied}/${available} applied; the app applies the rest at startup`);
      const columns = await client.query(`select column_name from information_schema.columns where table_name='orders' and column_name='service_rating'`);
      if (columns.rowCount) ok('office schema', 'orders.service_rating present');
      else warn('office schema', 'orders.service_rating missing; run the startup migration once');
    }
  } catch (error) {
    fail('database', `Cannot connect: ${error.message.split('\n')[0]}`);
  } finally {
    await client.end().catch(() => {});
  }
}

// --- Report ---------------------------------------------------------------------
for (const [level, name, detail] of report) console.log(`${level.padEnd(4)} ${name}${detail ? ` — ${detail}` : ''}`);
const failures = report.filter(([level]) => level === 'FAIL').length;
const warnings = report.filter(([level]) => level === 'WARN').length;
console.log(`\n${failures ? 'NOT READY' : 'READY'} — ${report.length - failures - warnings} ok, ${warnings} warning(s), ${failures} failure(s)`);
process.exitCode = failures ? 1 : 0;
