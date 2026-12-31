import { describe, expect, it } from 'vitest';
import { carrierFor, pageRates, quote, quoteFor } from '@/lib/pricing';
import { priceCents, priceFor } from '@/lib/post';

describe('prijs per poststuk', () => {
  it('rekent de eerste twee pagina’s in de basisprijs', () => {
    expect(quote('postnl', 'standard', 1)).toMatchObject({ cents: 149, extraPages: 0 });
    expect(quote('postnl', 'standard', 2)).toMatchObject({ cents: 149, extraPages: 0 });
  });

  it('telt elke pagina daarna tegen het extra tarief', () => {
    expect(quote('postnl', 'standard', 3)).toMatchObject({ cents: 174, extraPages: 1 });
    expect(quote('postnl', 'standard', 5)).toMatchObject({ cents: 224, extraPages: 3 });
    expect(quote('postnl', 'registered', 4)).toMatchObject({ cents: 449, extraPages: 2 });
  });

  it('kiest de vervoerder bij het land van de ontvanger', () => {
    expect(carrierFor('DE')).toBe('deutschepost');
    expect(carrierFor('NL')).toBe('postnl');
    expect(carrierFor(null)).toBe('postnl');
    expect(quoteFor('DE', 'standard', 2).carrier).toBe('deutschepost');
  });

  it('valt terug op één pagina bij onzin of nul', () => {
    expect(quote('postnl', 'standard', 0).pages).toBe(1);
    expect(quote('postnl', 'standard', Number.NaN).cents).toBe(149);
    expect(quote('postnl', 'standard', 2.7).pages).toBe(2);
  });

  it('houdt de basisprijs gelijk aan wat de site belooft', () => {
    // De landingspagina en Braini noemen deze bedragen; één tabel is de bron.
    expect(priceCents).toEqual({ standard: 149, registered: 399 });
    expect(pageRates.postnl.standard.base).toBe(priceCents.standard);
    expect(pageRates.postnl.registered.base).toBe(priceCents.registered);
    expect(priceFor('NL', 'standard', 2).cents).toBe(priceCents.standard);
    expect(priceFor('DE', 'registered', 2).cents).toBe(priceCents.registered);
  });
});
