import { afterEach, describe, expect, it } from 'vitest';
import {
  creditCheckoutParams,
  creditUrls,
  creditsCheckoutReady,
  creditsPerPack,
  creditsPriceId,
} from '@/lib/credits';

const touched = ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_CREDITS', 'STRIPE_CREDITS_PER_PACK'];

afterEach(() => {
  for (const key of touched) delete process.env[key];
});

describe('credits configuration', () => {
  it('treats a blank price id as "nothing to sell"', () => {
    process.env.STRIPE_PRICE_CREDITS = '   ';
    expect(creditsPriceId()).toBeNull();
    process.env.STRIPE_PRICE_CREDITS = ' price_123 ';
    expect(creditsPriceId()).toBe('price_123');
  });

  it('needs both a secret key and a price before anyone can buy', () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    expect(creditsCheckoutReady()).toBe(false);
    process.env.STRIPE_PRICE_CREDITS = 'price_123';
    expect(creditsCheckoutReady()).toBe(true);
    delete process.env.STRIPE_SECRET_KEY;
    expect(creditsCheckoutReady()).toBe(false);
  });

  it('uses ten signatures per pack unless the owner says otherwise', () => {
    expect(creditsPerPack()).toBe(10);
    process.env.STRIPE_CREDITS_PER_PACK = '25';
    expect(creditsPerPack()).toBe(25);
  });

  it('refuses a pack size that is not a sane number', () => {
    for (const value of ['0', '-5', '2.5', 'duizend', '5000']) {
      process.env.STRIPE_CREDITS_PER_PACK = value;
      expect(creditsPerPack()).toBe(10);
    }
  });

  it('returns to the signing tool, never to a caller-supplied URL', () => {
    expect(creditUrls('https://office.example.nl')).toEqual({
      success: 'https://office.example.nl/pdf-ondertekenen?tegoed=actief',
      cancel: 'https://office.example.nl/pdf-ondertekenen',
    });
  });

  it('marks the purchase as credits so the letter webhook leaves it alone', () => {
    process.env.STRIPE_CREDITS_PER_PACK = '25';
    const params = creditCheckoutParams('user-1', 'klant@example.nl', 'https://office.example.nl', 'price_123');
    expect(params.mode).toBe('payment');
    expect(params.client_reference_id).toBe('user-1');
    expect(params.metadata).toEqual({ kind: 'credits', office_user_id: 'user-1', credits: '25' });
    expect(params.success_url).toBe('https://office.example.nl/pdf-ondertekenen?tegoed=actief');
    expect(params.customer_email).toBe('klant@example.nl');
  });
});
