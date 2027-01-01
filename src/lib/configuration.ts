import type { Mode } from './post';
import { aiConfig, sharedServices } from './ai';

// Server-only. Only the small public mode value and read-only booleans go to clients.
export function officeOrigin() {
  const value = process.env.APP_ORIGIN?.trim() || process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      url.protocol === 'https:' ||
      (local && url.protocol === 'http:' && process.env.OFFICE_CHECKOUT === 'test')
    )
      return url.origin;
  } catch {
    return null;
  }
  return null;
}
export function mailConfigured() {
  const port = Number(process.env.SMTP_PORT || 587);
  return (
    // Het afzenderadres heeft een merkstandaard (braini@collabrains.nl), dus
    // MAIL_FROM is een keuze geworden en geen voorwaarde meer.
    !!process.env.SMTP_HOST?.trim() &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65535 &&
    !!process.env.SMTP_USER === !!process.env.SMTP_PASS
  );
}
export function providerFlags() {
  const desired = process.env.OFFICE_CHECKOUT?.trim() || 'preview';
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  const admin =
    !!process.env.ADMIN_PASSWORD ||
    !!process.env.ADMIN_PASSWORD_HASH ||
    (desired !== 'live' && !!process.env.PREVIEW_ADMIN_HASH);
  const checkoutKey = /^(?:s|r)k_(test|live)_.+/.exec(key)?.[1];
  const ai = aiConfig();
  return {
    requested: desired === 'preview' || desired === 'test' || desired === 'live' ? desired : 'invalid',
    url: officeOrigin(),
    stripeKey: !!checkoutKey,
    matches: checkoutKey === desired,
    webhook: /^whsec_\S+$/.test(process.env.STRIPE_WEBHOOK_SECRET?.trim() || ''),
    admin,
    mail: mailConfigured(),
    ai: ai.enabled,
    aiProvider: ai.provider,
    aiModel: ai.model || null,
    shared: sharedServices(),
    scheduler: (process.env.CRON_SECRET?.length || 0) >= 24,
  } as const;
}
export function checkoutMode(demo = false): Mode {
  const settings = providerFlags();
  if (demo || settings.requested === 'preview') return 'preview';
  if (settings.requested === 'invalid' || !settings.url || !settings.matches || !settings.webhook)
    return 'unavailable';
  if (settings.requested === 'live' && (!settings.admin || !settings.url.startsWith('https:')))
    return 'unavailable';
  return settings.requested;
}
