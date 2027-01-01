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
const localPgPassword = env('POSTGRES_PASSWORD');
if (!dbUrl && !localPgPassword) fail('DATABASE_URL', 'Required for every request and for migrations (or set POSTGRES_PASSWORD for --profile local)');
else if (!dbUrl) ok('DATABASE_URL', 'local profile — compose builds it from POSTGRES_*');
else {
  // libpq accepts a Unix-socket DSN such as postgresql://user@/db?host=/var/run/postgresql,
  // where the host is empty and lives in the query string. `new URL` rejects that
  // form, so recognise it first instead of calling a working DSN invalid.
  const socketMatch = /^postgres(?:ql)?:\/\/(?:[^@/]*@)?\/([^?]*)\?(.+)$/.exec(dbUrl);
  const socketHost = socketMatch ? new URLSearchParams(socketMatch[2]).get('host') : null;
  if (socketMatch && socketHost) {
    ok('DATABASE_URL', `socket ${socketHost}/${socketMatch[1]} — lokale verbinding, geen TLS nodig`);
  } else {
    try {
      const parsed = new URL(dbUrl);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) fail('DATABASE_URL', 'Not a postgresql:// URL');
      const remote = !['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname);
      // node-postgres only encrypts when the URL asks for it: a remote host
      // without sslmode=require/verify-* sends credentials and PII in the clear.
      const sslmode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
      const encrypted = ['require', 'verify-ca', 'verify-full'].includes(sslmode);
      if (remote && !encrypted)
        warn(
          'DATABASE_URL',
          sslmode
            ? `sslmode=${sslmode} does not guarantee encryption; use require/verify-full or a private network (NetBird)`
            : 'No sslmode on a remote host — node-postgres then connects without TLS; add ?sslmode=require or use a private network',
        );
      ok('DATABASE_URL', `${parsed.hostname}${parsed.pathname}${encrypted ? ' · TLS' : ''}`);
    } catch {
      fail('DATABASE_URL', 'Not a valid PostgreSQL URL');
    }
  }
}
const password = env('POSTGRES_PASSWORD');
if (password && (password.length < 16 || ['replace-with-a-long-random-password', 'postgres', 'password'].includes(password.toLowerCase())))
  fail('POSTGRES_PASSWORD', 'Too short or still a placeholder');
else if (!password && env('DATABASE_URL')) ok('POSTGRES_PASSWORD', 'not needed — using managed DATABASE_URL');
else if (!password) warn('POSTGRES_PASSWORD', 'Only for `docker compose --profile local`; Dokploy uses DATABASE_URL');
const appPort = env('APP_PORT') || '3000';
if (appPort && (!/^\d+$/.test(appPort) || Number(appPort) < 1 || Number(appPort) > 65535)) fail('APP_PORT', 'Must be a port number 1–65535');
else ok('APP_PORT', appPort);

// --- Checkout, payments, mail, AI ----------------------------------------------
const checkout = env('OFFICE_CHECKOUT') || 'preview';
if (!['preview', 'test', 'live'].includes(checkout)) fail('OFFICE_CHECKOUT', `Unknown mode "${checkout}"`);
else ok('OFFICE_CHECKOUT', checkout);
if (checkout === 'live') {
  if (!/^https:\/\//.test(origin)) fail('live checkout', 'APP_ORIGIN must be HTTPS');
  if (!/^s?k_(test|live)_/.test(env('STRIPE_SECRET_KEY'))) fail('live checkout', 'STRIPE_SECRET_KEY missing or not a Stripe key');
  if (!/^whsec_\S+$/.test(env('STRIPE_WEBHOOK_SECRET'))) fail('live checkout', 'STRIPE_WEBHOOK_SECRET missing — payments cannot be confirmed');
  // PREVIEW_ADMIN_HASH is ignored once OFFICE_CHECKOUT=live (see src/lib/auth.ts),
  // so it must not count as a live print-room credential here.
  if (!env('ADMIN_PASSWORD') && !env('ADMIN_PASSWORD_HASH'))
    fail('live checkout', 'No print-room credential configured — set ADMIN_PASSWORD or ADMIN_PASSWORD_HASH (PREVIEW_ADMIN_HASH is ignored on live)');
  else if (env('PREVIEW_ADMIN_HASH'))
    warn('PREVIEW_ADMIN_HASH', 'Set but ignored while OFFICE_CHECKOUT=live — remove it from the live environment');
}
// Office Premium is optional: without a recurring price the scanner stays a
// demo for everyone and /prijzen shows no subscribe button. Half configuration
// is the real risk, so say so loudly.
const premiumPrice = env('STRIPE_PRICE_PREMIUM');
if (premiumPrice && !/^price_\S+$/.test(premiumPrice))
  fail('premium', 'STRIPE_PRICE_PREMIUM must be a Stripe Price id (price_…)');
else if (premiumPrice && !env('STRIPE_SECRET_KEY'))
  fail('premium', 'STRIPE_PRICE_PREMIUM set without STRIPE_SECRET_KEY — nobody could subscribe');
else if (premiumPrice) ok('premium', 'subscription checkout configured');
else if (env('STRIPE_SECRET_KEY') && checkout === 'live')
  warn('premium', 'No STRIPE_PRICE_PREMIUM — /prijzen offers no subscription and the scanner stays a demo');
else warn('premium', 'not configured — scanner stays a demo for everyone');
// Tegoed voor pdf-ondertekenen is net als Premium optioneel; half ingesteld is
// het echte risico (een knop die naar een onbestaande prijs verwijst).
const creditsPrice = env('STRIPE_PRICE_CREDITS');
const pack = env('STRIPE_CREDITS_PER_PACK') || '10';
if (creditsPrice && !/^price_\S+$/.test(creditsPrice))
  fail('credits', 'STRIPE_PRICE_CREDITS must be a Stripe Price id (price_…)');
else if (creditsPrice && !env('STRIPE_SECRET_KEY'))
  fail('credits', 'STRIPE_PRICE_CREDITS set without STRIPE_SECRET_KEY — nobody could buy');
else if (!/^\d+$/.test(pack) || Number(pack) < 1 || Number(pack) > 1000)
  fail('credits', 'STRIPE_CREDITS_PER_PACK must be a number between 1 and 1000');
else if (creditsPrice) ok('credits', `credit pack of ${pack} configured`);
else warn('credits', 'not configured — pdf-ondertekenen stays at the three free signatures');
// Verzendlabels: zonder sleutels drukken we ons eigen label met QR, dus dit is
// nooit een blokkade. Half ingesteld is dat wel — dan verwacht je een echt label
// en krijg je stil ons eigen label.
const shippingProvider = (env('SHIPPING_PROVIDER') || '').toLowerCase();
const scKey = env('SENDCLOUD_PUBLIC_KEY'), scSecret = env('SENDCLOUD_SECRET_KEY');
const dpUrl = env('DP_PARTNER_URL'), dpKey = env('DP_PARTNER_KEY');
if (shippingProvider && !['sendcloud', 'deutschepost', 'internal'].includes(shippingProvider))
  fail('shipping', 'SHIPPING_PROVIDER must be sendcloud, deutschepost or internal');
else if (!!scKey !== !!scSecret)
  fail('shipping', 'Set both SENDCLOUD_PUBLIC_KEY and SENDCLOUD_SECRET_KEY, or neither');
else if (scKey && !env('SENDCLOUD_SHIPMENT_ID'))
  fail('shipping', 'SENDCLOUD_PUBLIC_KEY set without SENDCLOUD_SHIPMENT_ID — Sendcloud refuses the parcel');
else if (!!dpUrl !== !!dpKey) fail('shipping', 'Set both DP_PARTNER_URL and DP_PARTNER_KEY, or neither');
else if (shippingProvider === 'sendcloud' && !scKey)
  fail('shipping', 'SHIPPING_PROVIDER=sendcloud without Sendcloud keys');
else if (shippingProvider === 'deutschepost' && !dpUrl)
  fail('shipping', 'SHIPPING_PROVIDER=deutschepost without DP_PARTNER_URL');
else if (scKey) ok('shipping', 'Sendcloud labels + own barcode per poststuk');
else if (dpUrl) ok('shipping', `Deutsche Post labels (${env('DP_PARTNER_PRODUCT') || 'WARENPOST'}) + own barcode`);
else ok('shipping', 'own barcode + A6 label with QR (no carrier API)');
const smtpHost = env('SMTP_HOST'), smtpUser = env('SMTP_USER'), smtpPass = env('SMTP_PASS');
if (!smtpHost && (smtpUser || smtpPass)) fail('SMTP', 'SMTP_USER/SMTP_PASS set without SMTP_HOST');
if (smtpUser && !smtpPass) fail('SMTP', 'SMTP_USER set without SMTP_PASS');
const mailFrom = env('MAIL_FROM') || 'support@collabrains.nl';
const mailReply = env('MAIL_REPLY_TO') || 'support@collabrains.nl';
const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
if (!address.test(mailFrom)) fail('SMTP', 'MAIL_FROM must be an e-mail address');
else if (!address.test(mailReply)) fail('SMTP', 'MAIL_REPLY_TO must be an e-mail address');
if (smtpHost) {
  ok('SMTP', `${smtpHost}:${env('SMTP_PORT') || 587} · ${env('MAIL_SENDER_NAME') || 'Braini van CollaBrains'} <${mailFrom}>, antwoord naar ${mailReply}`);
  if (!env('CRON_SECRET') || env('CRON_SECRET').length < 24) warn('CRON_SECRET', 'Set a random 24+ character secret so deferred order emails can retry');
}
if (!smtpHost) warn('SMTP', 'No mail configured: payment and shipping emails stay queued');
const containerNameHosts = ['ollama', 'paperless', 'authelia', 'stalwart'];
const parseHost = (value) => {
  try {
    return new URL(value.startsWith('http') ? value : `http://${value}`).hostname;
  } catch {
    return '';
  }
};
for (const [key] of [['AI_BASE_URL'], ['OLLAMA_HOST'], ['PAPERLESS_URL'], ['AUTHELIA_URL'], ['STALWART_URL']]) {
  const host = parseHost(env(key));
  if (host && containerNameHosts.includes(host))
    warn(key, `host "${host}" only resolves on a shared Docker network — cross-host services need a NetBird IP (e.g. http://100.64.x.y:PORT)`);
}
const aiProvider = env('AI_PROVIDER').toLowerCase();
const aiModel = env('AI_MODEL') || env('OPENAI_MODEL') || env('OLLAMA_MODEL');
if (aiProvider && !['openai', 'ollama', 'off'].includes(aiProvider)) fail('AI_PROVIDER', `Unknown provider "${aiProvider}" (use openai, ollama or off)`);
else if (aiProvider === 'off') ok('AI', 'disabled (AI_PROVIDER=off)');
else if (env('AI_API_KEY') || env('OPENAI_API_KEY')) ok('AI', `openai · ${aiModel || 'gpt-4o (default)'}`);
else if (env('AI_BASE_URL') || env('OLLAMA_HOST')) ok('AI', `ollama · ${aiModel || 'llama3.1:8b (default)'} · ${env('AI_BASE_URL') || env('OLLAMA_HOST')}`);
else warn('AI', 'No AI provider configured: letter drafting runs in labelled example mode');

// --- Shared Dokploy-project services (optional, project-wide) -------------------
for (const [key, label] of [['AUTHELIA_URL', 'Authelia'], ['STALWART_URL', 'Stalwart'], ['PAPERLESS_URL', 'Paperless'], ['NETBIRD_API_URL', 'NetBird']]) {
  const value = env(key);
  if (!value) warn(label, `${key} not set — shared Dokploy service stays disabled`);
  else {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) fail(key, 'Must be an http(s) URL');
      else ok(label, value);
    } catch {
      fail(key, 'Not a valid URL');
    }
  }
}
if (env('PAPERLESS_URL') && !env('PAPERLESS_TOKEN')) fail('PAPERLESS_TOKEN', 'PAPERLESS_URL set without token');
if (env('STALWART_URL') && !env('STALWART_ADMIN_TOKEN')) warn('Stalwart', 'URL set but STALWART_ADMIN_TOKEN missing — inbox provisioning stays disabled');
if (env('STALWART_ADMIN_TOKEN') && !env('STALWART_URL')) fail('STALWART_ADMIN_TOKEN', 'Token set without STALWART_URL');
const inboxDomain = env('STALWART_INBOX_DOMAIN');
if (env('STALWART_URL') && !inboxDomain) warn('STALWART_INBOX_DOMAIN', 'Not set — inbox provisioning needs the inbox domain (e.g. in.collabrains.nl)');
else if (inboxDomain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(inboxDomain)) fail('STALWART_INBOX_DOMAIN', 'Not a valid domain');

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

// --- Deploy artifacts (Dokploy builds these directly) ---------------------------
if (existsSync('Dockerfile') && readFileSync('Dockerfile', 'utf8').includes('HEALTHCHECK')) ok('Dockerfile', 'multi-stage + HEALTHCHECK');
else fail('Dockerfile', 'Missing or without HEALTHCHECK');
if (existsSync('compose.yaml') && readFileSync('compose.yaml', 'utf8').includes('x-shared-env')) ok('compose.yaml', 'shared project environment present');
else fail('compose.yaml', 'Missing or without x-shared-env anchors');

// A key that .env.example documents but compose.yaml never interpolates is a
// silent no-op in every deployment (PREVIEW_ADMIN_HASH shipped that way).
if (existsSync('.env.example') && existsSync('compose.yaml')) {
  const documented = [
    ...new Set([...readFileSync('.env.example', 'utf8').matchAll(/^([A-Z0-9_]+)=/gm)].map((m) => m[1])),
  ];
  const consumed = new Set(
    [...readFileSync('compose.yaml', 'utf8').matchAll(/\$\{([A-Z0-9_]+)/g)].map((m) => m[1]),
  );
  const orphaned = documented.filter((key) => !consumed.has(key));
  if (orphaned.length)
    fail('compose.yaml', `documented in .env.example but never passed to the container: ${orphaned.join(', ')}`);
  else ok('compose.yaml', `${documented.length}/${documented.length} documented variables are wired through`);
}

// --- Runtime files --------------------------------------------------------------
for (const file of [
  'public/brand/globe.webp', 'public/brand/coastlines.png',
  'public/languages/nld.traineddata.gz', 'public/languages/deu.traineddata.gz',
  'public/brand/type/Allura-Regular.ttf', 'drizzle/0001_office_feedback.sql', 'drizzle/0002_inboxes.sql', 'drizzle/0003_personal.sql', 'drizzle/0004_simple_colossus.sql',
]) (existsSync(file) && readFileSync(file).length ? ok : fail)('asset', `${file} ${existsSync(file) ? '' : 'is missing'}`);
// og:image targets from src/lib/seo.ts. They are generated by
// `node scripts/build-social.mjs` (needs Chromium + a running preview), so they
// are easy to forget and every shared link then shows a broken card.
for (const lang of ['nl', 'de'])
  (existsSync(`public/brand/office-${lang}.jpg`) ? ok : warn)(
    'social card',
    `public/brand/office-${lang}.jpg ${existsSync(`public/brand/office-${lang}.jpg`) ? 'present' : 'missing — generate it with node scripts/build-social.mjs, otherwise og:image 404s on every page'}`,
  );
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
