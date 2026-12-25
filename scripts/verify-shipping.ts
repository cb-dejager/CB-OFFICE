import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '@/db';
import { orders, users } from '@/db/schema';
import { createSession } from '@/lib/auth';
import { shippingProof } from '@/lib/shipping-proof';

// Requires a dedicated, empty development DB. Runs a short-lived standalone build, no mail, AI or payments.
async function verify() {
  const database = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ['127.0.0.1', 'localhost'].includes(database.hostname) &&
      /^\/[a-z0-9_]+_test$/.test(database.pathname) &&
      !database.search,
    'Use a disposable local DATABASE_URL ending in _test.',
  );
  const port = String(30200 + Math.floor(Math.random() * 500));
  const base = `http://127.0.0.1:${port}`;
  const relayKey = randomUUID();
  const app = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
      PORT: port,
      HOSTNAME: '127.0.0.1',
      DATABASE_URL: database.href,
      APP_ORIGIN: 'https://office.example.test',
      OFFICE_CHECKOUT: 'preview',
      BRAINI_RELAY_TOKEN: relayKey,
      SMTP_HOST: '',
      OPENAI_API_KEY: '',
      STRIPE_SECRET_KEY: '',
      CRON_SECRET: '',
    },
    stdio: 'inherit',
  });
  const owners = [randomUUID(), randomUUID(), randomUUID()];
  let created = false;
  try {
    let healthy = false;
    for (let i = 0; i < 60 && app.exitCode === null; i++) {
      if (
        await fetch(`${base}/api/health`)
          .then((res) => res.ok)
          .catch(() => false)
      ) {
        healthy = true;
        break;
      }
      await sleep(250);
    }
    assert.ok(healthy && app.exitCode === null, 'Test application not started');
    const relay = (key: string, question: string) =>
      fetch(`${base}/api/braini/help`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ question, locale: 'de' }),
      });
    assert.equal((await relay('', 'Hallo')).status, 401);
    const reply = await (await relay(relayKey, 'Wie viel kostet ein Brief?')).json();
    assert.equal(reply.topic, 'price');
    assert.equal(reply.name, 'Braini');
    assert.equal(reply.url, 'https://office.example.test/?taal=de#tarieven');
    assert.equal(
      (await (await relay(relayKey, 'Ich möchte mit einem Mitarbeiter sprechen')).json()).handover,
      true,
    );
    console.log('OK: optional authenticated Braini adapter and human handoff');
    assert.equal(
      (await db.select({ id: orders.id }).from(orders).limit(1)).length,
      0,
      'Requires an empty orders table',
    );
    await db
      .insert(users)
      .values(owners.map((id, i) => ({ id, email: `${id}@example.test`, name: 'Example', isDemo: i === 2 })));
    created = true;
    const owner = await createSession(owners[0]);
    const stranger = await createSession(owners[1]);
    const entry = (n: number): typeof orders.$inferInsert => ({
      userId: owners[0],
      orderNumber: `TEST-OFFICE-${n}`,
      senderName: 'Test',
      recipientName: 'Test',
      senderCountry: 'NL',
      senderAddress: 'Test',
      recipientCountry: 'DE',
      recipientAddress: 'Test',
      body: 'Test',
      checkoutMode: 'live',
      status: 'sent',
      paidAt: new Date(),
      sentAt: new Date(),
    });
    const rejected = await db
      .insert(orders)
      .values([
        { ...entry(1), checkoutMode: 'preview' },
        { ...entry(2), checkoutMode: 'test' },
        { ...entry(3), paidAt: null },
        { ...entry(4), sentAt: null },
        { ...entry(5), status: 'printed' },
        { ...entry(6), userId: owners[2] },
      ])
      .returning({ id: orders.id });
    assert.deepEqual(await shippingProof(), { sent: 0, reviews: null });
    const rate = async (id: string, stars: number | null, session = owner) => {
      const response = await fetch(`${base}/api/orders/${id}/rating`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: `cbo_session=${session}` },
        body: JSON.stringify({ stars }),
      });
      return response.status;
    };
    for (const { id } of rejected) assert.equal(await rate(id, 4), 404);
    const [a, b, c] = await db
      .insert(orders)
      .values([entry(7), entry(8), entry(9)])
      .returning({ id: orders.id });
    assert.equal(await rate(a.id, 3, ''), 403);
    assert.equal(await rate(a.id, 3, stranger), 404);
    for (const score of [0, 6, 3.2]) assert.equal(await rate(a.id, score), 422);
    assert.equal(await rate(a.id, 5), 200);
    assert.equal(await rate(b.id, 4), 200);
    assert.deepEqual(await shippingProof(), { sent: 3, reviews: null });
    assert.equal(await rate(c.id, 1), 200);
    assert.deepEqual(await shippingProof(), { sent: 3, reviews: { total: 3, average: 3.3 } });
    const html = await fetch(base).then((r) => r.text());
    assert.match(html, /Al 3 brieven verstuurd/);
    assert.ok(html.includes('3,3') && !html.includes(owners[0]));
    assert.equal(await rate(a.id, 1), 200);
    assert.deepEqual(await shippingProof(), { sent: 3, reviews: { total: 3, average: 2 } });
    assert.equal(await rate(a.id, null), 200);
    assert.deepEqual(await shippingProof(), { sent: 3, reviews: null });
    console.log(
      'OK: standalone startup, permitted orders only, private per-order rating, no score filtering or duplicate votes, withdrawal',
    );
  } finally {
    if (app.exitCode === null) {
      const stopped = once(app, 'exit');
      app.kill('SIGTERM');
      await Promise.race([stopped, sleep(3000, undefined, { ref: false })]);
      if (app.exitCode === null) app.kill('SIGKILL');
    }
    if (created) {
      await db.delete(orders).where(inArray(orders.userId, owners));
      for (const id of owners) await db.delete(users).where(eq(users.id, id));
    }
  }
}
verify()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
