import { count, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { orderEmails } from '@/db/schema';
import { checkoutMode, providerFlags } from '@/lib/configuration';
import { verifyAdmin } from '@/lib/auth';
import { transport } from '@/lib/mailer';
import { stripeClient } from '@/lib/payments';
import { allowCall } from '@/lib/limits';
import { aiConfig } from '@/lib/ai';

async function check(enabled: boolean, ping: () => Promise<boolean>) {
  if (!enabled) return 'missing';
  try {
    return (await ping()) ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}
async function status(probe: boolean) {
  if (!(await verifyAdmin())) return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (probe && !allowCall('checks', 'admin'))
    return Response.json({ error: 'Limit reached' }, { status: 429 });
  const flags = providerFlags();
  const [outbox] = await db.select({ n: count() }).from(orderEmails).where(isNull(orderEmails.deliveredAt));
  const [stripe, ai, mail] = probe
    ? await Promise.all([
        check(flags.stripeKey, async () => {
          const result = await stripeClient().balance.retrieve();
          return result.livemode === (flags.requested === 'live');
        }),
        check(flags.ai, async () => {
          const cfg = aiConfig();
          if (cfg.provider === 'ollama') {
            // Ollama: model moet lokaal getrokken zijn (ollama pull <model>).
            const res = await fetch(`${cfg.baseUrl}/models`, {
              headers: { Authorization: `Bearer ${cfg.apiKey}` },
              cache: 'no-store',
              redirect: 'error',
              signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) return false;
            const data = (await res.json()) as { data?: { id?: string }[] };
            return !!data.data?.some((m) => m.id === cfg.model);
          }
          const model = encodeURIComponent(cfg.model || 'gpt-4o');
          if (model === '.' || model === '..') return false;
          const res = await fetch(`${cfg.baseUrl}/models/${model}`, {
            headers: { Authorization: `Bearer ${cfg.apiKey}` },
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
          });
          return res.ok;
        }),
        check(flags.mail, async () => {
          const mailer = transport();
          try {
            return await mailer.verify();
          } finally {
            mailer.close();
          }
        }),
      ])
    : [];
  return Response.json(
    { ...flags, mode: checkoutMode(), pendingEmails: outbox.n, tests: probe ? { stripe, mail, ai } : null },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
export function GET() {
  return status(false);
}
export function POST() {
  return status(true);
}
