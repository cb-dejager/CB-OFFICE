// Prijs per poststuk. Eén A4-vel (twee pagina's dubbelzijdig) zit in de
// basisprijs; elke pagina extra kost papier, inkt en gewicht — en bij de
// vervoerder telt het gewicht mee. Bewust één tabel, zodat een tariefwijziging
// één regel is en niet verspreid raakt over de UI.
//
// De Deutsche Post-tarieven komen later uit de partner-API; tot die er is,
// gebruikt die carrier dezelfde staffel. `carrierRates` is de plek waar dat
// verschil straks landt.
export type Carrier = 'postnl' | 'deutschepost';
export type Method = 'standard' | 'registered';

export type Rate = {
  /** Basisbedrag in centen, inclusief `included` pagina's. */
  base: number;
  /** Hoeveel pagina's in de basisprijs zitten (één vel, dubbelzijdig). */
  included: number;
  /** Wat elke pagina daarboven kost, in centen. */
  perExtraPage: number;
};

const standardRate: Rate = { base: 149, included: 2, perExtraPage: 25 };
const registeredRate: Rate = { base: 399, included: 2, perExtraPage: 25 };

export const pageRates: Record<Carrier, Record<Method, Rate>> = {
  postnl: { standard: standardRate, registered: registeredRate },
  deutschepost: { standard: standardRate, registered: registeredRate },
};

/** De vervoerder hoort bij het land van de ontvanger. */
export function carrierFor(country: string | null | undefined): Carrier {
  return country === 'DE' ? 'deutschepost' : 'postnl';
}

export type Quote = {
  cents: number;
  pages: number;
  extraPages: number;
  carrier: Carrier;
  method: Method;
};

/**
 * Wat één poststuk kost bij dit aantal pagina's. `pages` telt de vellen zoals
 * ze uit de printer komen: een brief van drie kantjes is twee vellen, maar we
 * rekenen per pagina die bedrukt wordt — dat is wat de klant ziet.
 */
export function quote(carrier: Carrier, method: Method, pages: number): Quote {
  const rate = pageRates[carrier][method];
  const count = Math.max(1, Math.floor(pages) || 1);
  const extraPages = Math.max(0, count - rate.included);
  return {
    cents: rate.base + extraPages * rate.perExtraPage,
    pages: count,
    extraPages,
    carrier,
    method,
  };
}

export function quoteFor(country: string | null | undefined, method: Method, pages: number) {
  return quote(carrierFor(country), method, pages);
}
