import { afterEach, describe, expect, it } from 'vitest';
import {
  premiumCheckoutReady,
  premiumPriceId,
  premiumSubscriptionParams,
  premiumUrls,
} from '@/lib/premium';

const touched = ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_PREMIUM'];

afterEach(() => {
  for (const key of touched) delete process.env[key];
});

describe('premium configuration', () => {
  it('treats a blank price id as "not configured"', () => {
    process.env.STRIPE_PRICE_PREMIUM = '   ';
    expect(premiumPriceId()).toBeNull();
    process.env.STRIPE_PRICE_PREMIUM = ' price_123 ';
    expect(premiumPriceId()).toBe('price_123');
  });

  it('needs both a secret key and a price before anyone can subscribe', () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    expect(premiumCheckoutReady()).toBe(false);
    process.env.STRIPE_PRICE_PREMIUM = 'price_123';
    expect(premiumCheckoutReady()).toBe(true);
    delete process.env.STRIPE_SECRET_KEY;
    expect(premiumCheckoutReady()).toBe(false);
  });

  it('returns to our own pages, never to a caller-supplied URL', () => {
    expect(premiumUrls('https://office.example.nl')).toEqual({
      success: 'https://office.example.nl/profiel?abonnement=actief',
      cancel: 'https://office.example.nl/prijzen',
      portal: 'https://office.example.nl/profiel',
    });
  });

  it('puts the account on the subscription itself, not only on the session', () => {
    const params = premiumSubscriptionParams('user-1', 'klant@example.nl', 'https://office.example.nl', 'price_123');
    expect(params.mode).toBe('subscription');
    expect(params.line_items).toEqual([{ price: 'price_123', quantity: 1 }]);
    expect(params.client_reference_id).toBe('user-1');
    expect(params.metadata).toEqual({ office_user_id: 'user-1' });
    // De webhook leest dit veld om het abonnement aan een account te koppelen.
    expect(params.subscription_data?.metadata).toEqual({ office_user_id: 'user-1' });
    expect(params.customer_email).toBe('klant@example.nl');
    expect(params.success_url).toContain('/profiel');
    expect(params.cancel_url).toContain('/prijzen');
    expect(params.allow_promotion_codes).toBe(true);
  });
});
