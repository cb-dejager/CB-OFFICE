// Verzendlabels per poststuk. Twee echte koppelingen en één terugvaloptie:
//
//  · Sendcloud  — de PostNL-kant. Eén POST /api/v2/parcels met `request_label`
//                 levert de track & trace-code en de label-PDF.
//  · Deutsche Post (partner-API) — de Duitse kant. Het veldmapping hieronder is
//                 de vorm die wij verwachten; bevestig die met het contract en
//                 pas alleen `deutschePost()` aan als de partner anders heet.
//  · intern      — zonder sleutels of in testmodus. Wij maken de code en de
//                 label-PDF zelf (QR + adres), zodat de keten nooit stukloopt.
//
// Geen enkele fout hier mag de betaalafhandeling laten klappen: de aanroeper
// krijgt altijd een resultaat, met `status: 'failed'` als de vervoerder niet
// meewerkt.
export type LabelProvider = 'sendcloud' | 'deutschepost' | 'internal';

export type LabelRecord = {
  provider: LabelProvider;
  barcode: string;
  tracking: string | null;
  /** Link naar de label-PDF van de vervoerder; leeg bij `internal`. */
  url: string | null;
  /** Track & trace-pagina, als de vervoerder die geeft. */
  trackingUrl: string | null;
  status: 'created' | 'failed';
  error: string | null;
  createdAt: string;
};

export type LabelOrder = {
  orderNumber: string;
  recipientName: string;
  recipientAddress: string;
  recipientCountry: string;
  senderName: string;
  senderAddress: string;
  senderCountry: string;
  shippingMethod: string | null;
  pageCount: number;
  checkoutMode: string;
};

const env = (key: string) => process.env[key]?.trim() || '';

export function sendcloudReady() {
  return !!(env('SENDCLOUD_PUBLIC_KEY') && env('SENDCLOUD_SECRET_KEY') && env('SENDCLOUD_SHIPMENT_ID'));
}

export function deutschePostReady() {
  return !!(env('DP_PARTNER_URL') && env('DP_PARTNER_KEY'));
}

/** Welke koppeling we gebruiken; `SHIPPING_PROVIDER` mag het expliciet vastzetten. */
export function labelProvider(mode: string): LabelProvider {
  const wanted = env('SHIPPING_PROVIDER').toLowerCase();
  // Een testorder hoort nooit een echt label bij een vervoerder aan te vragen.
  if (mode !== 'live') return 'internal';
  if (wanted === 'sendcloud') return 'sendcloud';
  if (wanted === 'deutschepost') return 'deutschepost';
  if (wanted === 'internal') return 'internal';
  if (sendcloudReady()) return 'sendcloud';
  if (deutschePostReady()) return 'deutschepost';
  return 'internal';
}

type Parts = { street: string; postal: string; city: string };

/**
 * Onze adressen zijn vrije regels (straat, huisnummer, postcode, plaats). De
 * vervoerders willen losse velden. De postcode is het enige betrouwbare
 * baken; alles daarvoor is straat, alles erna is plaats.
 */
export function splitAddress(address: string, country: string): Parts {
  const lines = address
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const pattern = country === 'NL' ? /\b[1-9]\d{3}\s?[A-Z]{2}\b/i : /\b\d{5}\b/;
  const index = lines.findIndex((line) => pattern.test(line));
  if (index < 0) {
    return { street: lines.slice(0, 2).join(' '), postal: '', city: lines.slice(2).join(' ') };
  }
  const match = lines[index].match(pattern)![0];
  const postal = match.replace(/\s/g, '').toUpperCase();
  const rest = lines[index]
    .replace(match, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const city = [rest, ...lines.slice(index + 1)].filter(Boolean).join(' ');
  return { street: lines.slice(0, index).join(' ') || lines[0], postal, city };
}

function failure(provider: LabelProvider, barcode: string, error: unknown): LabelRecord {
  const message = error instanceof Error ? error.message : String(error);
  return {
    provider,
    barcode,
    tracking: null,
    url: null,
    trackingUrl: null,
    status: 'failed',
    error: message.slice(0, 240),
    createdAt: new Date().toISOString(),
  };
}

async function sendcloud(order: LabelOrder & { barcode: string }): Promise<LabelRecord> {
  const auth = Buffer.from(`${env('SENDCLOUD_PUBLIC_KEY')}:${env('SENDCLOUD_SECRET_KEY')}`).toString('base64');
  const parts = splitAddress(order.recipientAddress, order.recipientCountry);
  const res = await fetch('https://panel.sendcloud.sc/api/v2/parcels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify({
      parcel: {
        name: order.recipientName,
        street: parts.street,
        city: parts.city,
        postal_code: parts.postal,
        country: { iso_2: order.recipientCountry },
        weight: Math.max(0.02, Math.round(order.pageCount * 0.005 * 100) / 100).toFixed(2),
        request_label: true,
        shipment: { id: Number(env('SENDCLOUD_SHIPMENT_ID')) },
        reference: order.orderNumber,
        // Onze eigen code gaat mee als referentie, zodat de printkamer hem ook
        // terugziet als de vervoerder een eigen barcode afdrukt.
        external_reference: order.barcode,
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as
    | {
        parcel?: {
          tracking_number?: string;
          tracking_url?: string;
          label?: { label_printer?: string; normal_printer?: string[] };
        };
        error?: { message?: string };
      }
    | null;
  if (!res.ok || !body?.parcel)
    throw new Error(body?.error?.message || `sendcloud ${res.status}`);
  const parcel = body.parcel;
  return {
    provider: 'sendcloud',
    barcode: order.barcode,
    tracking: parcel.tracking_number || null,
    url: parcel.label?.label_printer || parcel.label?.normal_printer?.[0] || null,
    trackingUrl: parcel.tracking_url || null,
    status: parcel.label ? 'created' : 'failed',
    error: parcel.label ? null : 'no label in response',
    createdAt: new Date().toISOString(),
  };
}

async function deutschePost(order: LabelOrder & { barcode: string }): Promise<LabelRecord> {
  const parts = splitAddress(order.recipientAddress, order.recipientCountry);
  const sender = splitAddress(order.senderAddress, order.senderCountry);
  const res = await fetch(env('DP_PARTNER_URL'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('DP_PARTNER_KEY')}` },
    body: JSON.stringify({
      // Het product uit het partnercontract, bijvoorbeeld Warenpost of Großbrief.
      product: env('DP_PARTNER_PRODUCT') || 'WARENPOST',
      reference: order.barcode,
      orderNumber: order.orderNumber,
      registered: order.shippingMethod === 'registered',
      weightGrams: Math.max(20, order.pageCount * 5),
      recipient: {
        name: order.recipientName,
        street: parts.street,
        postalCode: parts.postal,
        city: parts.city,
        country: order.recipientCountry,
      },
      sender: { name: order.senderName, street: sender.street, postalCode: sender.postal, city: sender.city },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as
    | {
        barcode?: string;
        tracking?: string;
        trackingUrl?: string;
        label?: { pdf?: string; url?: string };
        message?: string;
      }
    | null;
  if (!res.ok || !body) throw new Error(body?.message || `deutsche post ${res.status}`);
  const pdf = body.label?.pdf || '';
  const url = body.label?.url || (pdf ? (pdf.startsWith('data:') ? pdf : `data:application/pdf;base64,${pdf}`) : null);
  return {
    provider: 'deutschepost',
    barcode: body.barcode || order.barcode,
    tracking: body.tracking || null,
    url,
    trackingUrl: body.trackingUrl || null,
    status: url ? 'created' : 'failed',
    error: url ? null : 'no label in response',
    createdAt: new Date().toISOString(),
  };
}

export async function createLabel(order: LabelOrder & { barcode: string }): Promise<LabelRecord> {
  const provider = labelProvider(order.checkoutMode);
  try {
    if (provider === 'sendcloud') return await sendcloud(order);
    if (provider === 'deutschepost') return await deutschePost(order);
    // Zonder koppeling maken we de code hier en drukt de printkamer onze eigen
    // label-PDF af (zie /api/orders/[id]/label).
    return {
      provider: 'internal',
      barcode: order.barcode,
      tracking: null,
      url: null,
      trackingUrl: null,
      status: 'created',
      error: null,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error('[labels] provider failed', provider, error instanceof Error ? error.message : error);
    return failure(provider, order.barcode, error);
  }
}
