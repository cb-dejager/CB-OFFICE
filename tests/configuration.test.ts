import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkoutMode, mailConfigured, officeOrigin, providerFlags } from '@/lib/configuration';

// configuration.ts reads process.env on every call, so every test states the
// full relevant environment instead of inheriting it.
const KEYS = [
  'APP_ORIGIN',
  'APP_URL',
  'NEXT_PUBLIC_APP_URL',
  'OFFICE_CHECKOUT',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'ADMIN_PASSWORD',
  'ADMIN_PASSWORD_HASH',
  'PREVIEW_ADMIN_HASH',
  'CRON_SECRET',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'MAIL_FROM',
  'AI_PROVIDER',
  'AI_API_KEY',
  'AI_MODEL',
  'AI_BASE_URL',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'OLLAMA_HOST',
  'OLLAMA_MODEL',
] as const;

const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of KEYS) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const LIVE = {
  APP_ORIGIN: 'https://office.example.nl',
  OFFICE_CHECKOUT: 'live',
  STRIPE_SECRET_KEY: 'sk_live_abc123',
  STRIPE_WEBHOOK_SECRET: 'whsec_abc123',
  ADMIN_PASSWORD: 'print-room-secret',
} as const;

function env(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
}

describe('officeOrigin', () => {
  it('accepts a bare HTTPS origin', () => {
    env({ APP_ORIGIN: 'https://office.example.nl' });
    expect(officeOrigin()).toBe('https://office.example.nl');
  });

  it('rejects a path, query, hash or credentials', () => {
    for (const value of [
      'https://office.example.nl/app',
      'https://office.example.nl/?a=1',
      'https://office.example.nl/#top',
      'https://user:pass@office.example.nl',
    ]) {
      env({ APP_ORIGIN: value });
      expect(officeOrigin(), value).toBeNull();
    }
  });

  it('allows plain HTTP only on loopback and only in test mode', () => {
    env({ APP_ORIGIN: 'http://localhost:3000' });
    expect(officeOrigin()).toBeNull();
    env({ OFFICE_CHECKOUT: 'test' });
    expect(officeOrigin()).toBe('http://localhost:3000');
  });

  it('falls back to the legacy APP_URL / NEXT_PUBLIC_APP_URL names', () => {
    env({ APP_URL: 'https://legacy.example.nl' });
    expect(officeOrigin()).toBe('https://legacy.example.nl');
    delete process.env.APP_URL;
    env({ NEXT_PUBLIC_APP_URL: 'https://public.example.nl' });
    expect(officeOrigin()).toBe('https://public.example.nl');
  });
});

describe('mailConfigured', () => {
  it('needs a host; de afzender heeft een merkstandaard', () => {
    env({});
    expect(mailConfigured()).toBe(false);
    env({ MAIL_FROM: 'office@example.nl' });
    expect(mailConfigured()).toBe(false);
    env({ SMTP_HOST: 'smtp.example.nl' });
    expect(mailConfigured()).toBe(true);
  });

  it('rejects half a credential pair and an invalid port', () => {
    env({ SMTP_HOST: 'smtp.example.nl', MAIL_FROM: 'office@example.nl', SMTP_USER: 'u' });
    expect(mailConfigured()).toBe(false);
    env({ SMTP_PASS: 'p' });
    expect(mailConfigured()).toBe(true);
    env({ SMTP_PORT: '70000' });
    expect(mailConfigured()).toBe(false);
    env({ SMTP_PORT: '0' });
    expect(mailConfigured()).toBe(false);
  });
});

describe('providerFlags', () => {
  it('reports a Stripe key that does not match the requested mode', () => {
    env({ ...LIVE, STRIPE_SECRET_KEY: 'sk_test_abc123' });
    expect(providerFlags()).toMatchObject({ requested: 'live', stripeKey: true, matches: false });
  });

  it('flags an unknown OFFICE_CHECKOUT value', () => {
    env({ OFFICE_CHECKOUT: 'production' });
    expect(providerFlags().requested).toBe('invalid');
  });

  it('treats PREVIEW_ADMIN_HASH as an admin credential only outside live', () => {
    env({ OFFICE_CHECKOUT: 'preview', PREVIEW_ADMIN_HASH: 'salt:hash' });
    expect(providerFlags().admin).toBe(true);
    env({ OFFICE_CHECKOUT: 'live' });
    expect(providerFlags().admin).toBe(false);
  });

  it('requires a 24-character scheduler secret', () => {
    env({ CRON_SECRET: 'too-short' });
    expect(providerFlags().scheduler).toBe(false);
    env({ CRON_SECRET: 'x'.repeat(24) });
    expect(providerFlags().scheduler).toBe(true);
  });
});

describe('checkoutMode', () => {
  it('defaults to preview with no configuration at all', () => {
    expect(checkoutMode()).toBe('preview');
  });

  it('is never live for a demo account', () => {
    env(LIVE);
    expect(checkoutMode()).toBe('live');
    expect(checkoutMode(true)).toBe('preview');
  });

  it('is unavailable when the Stripe key belongs to another mode', () => {
    env({ ...LIVE, STRIPE_SECRET_KEY: 'sk_test_abc123' });
    expect(checkoutMode()).toBe('unavailable');
  });

  it('is unavailable without a webhook secret', () => {
    env({ ...LIVE, STRIPE_WEBHOOK_SECRET: '' });
    expect(checkoutMode()).toBe('unavailable');
  });

  it('is unavailable for live without an admin credential', () => {
    env({ ...LIVE, ADMIN_PASSWORD: '' });
    expect(checkoutMode()).toBe('unavailable');
  });

  it('never reaches live over plain HTTP', () => {
    // officeOrigin() already refuses http outside test mode; checkoutMode's own
    // https check is defence in depth, so the observable behaviour is what we
    // pin: a loopback http origin can be live-configured and still not go live.
    env({ ...LIVE, APP_ORIGIN: 'http://localhost:3000' });
    expect(officeOrigin()).toBeNull();
    expect(checkoutMode()).toBe('unavailable');

    env({ OFFICE_CHECKOUT: 'test', STRIPE_SECRET_KEY: 'sk_test_abc123' });
    expect(checkoutMode()).toBe('test');
  });

  it('is unavailable when APP_ORIGIN is unusable', () => {
    env({ ...LIVE, APP_ORIGIN: 'https://office.example.nl/sub' });
    expect(checkoutMode()).toBe('unavailable');
  });

  it('is unavailable for an unknown mode', () => {
    env({ ...LIVE, OFFICE_CHECKOUT: 'production' });
    expect(checkoutMode()).toBe('unavailable');
  });
});
