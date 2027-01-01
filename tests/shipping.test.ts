import { afterEach, describe, expect, it } from 'vitest';
import { barcodeFor, checkLetter, qrPayload, validBarcode } from '@/lib/shipping/barcode';
import { labelProvider, splitAddress } from '@/lib/shipping/labels';
import { previewPages } from '@/lib/printing';

describe('barcode per poststuk', () => {
  it('maakt een code met controleletter die de controle doorstaat', () => {
    const code = barcodeFor('CBO-7F3A9C21B4', new Date('2026-05-04T09:00:00Z'));
    expect(code.startsWith('CB267F3A9C21B4')).toBe(true);
    expect(code).toHaveLength(15);
    expect(validBarcode(code)).toBe(true);
  });

  it('geeft dezelfde code voor hetzelfde poststuk', () => {
    const at = new Date('2026-05-04T09:00:00Z');
    expect(barcodeFor('CBO-7F3A9C21B4', at)).toBe(barcodeFor('CBO-7F3A9C21B4', at));
  });

  it('geeft een andere code voor een ander poststuk', () => {
    const at = new Date('2026-05-04T09:00:00Z');
    expect(barcodeFor('CBO-7F3A9C21B4', at)).not.toBe(barcodeFor('CBO-7F3A9C21B5', at));
  });

  it('merkt een typefout op', () => {
    const code = barcodeFor('CBO-7F3A9C21B4', new Date('2026-05-04T09:00:00Z'));
    const wrong = code.slice(0, 5) + (code[5] === 'A' ? 'B' : 'A') + code.slice(6);
    expect(validBarcode(wrong)).toBe(false);
    expect(validBarcode('onzin')).toBe(false);
  });

  it('neemt geen I of O in de code op: die lees je verkeerd', () => {
    // Een ordernummer met I of O blijft bruikbaar: die letters worden 1 en 0.
    const code = barcodeFor('CBO-IIOOIIOO12', new Date('2026-05-04T09:00:00Z'));
    expect(validBarcode(code)).toBe(true);
    expect(code).not.toMatch(/[IO]/);
  });

  it('houdt de controleletter binnen het alfabet', () => {
    expect(checkLetter('CB267F3A9C21B4')).toHaveLength(1);
    expect(() => checkLetter('CB26-O')).toThrow();
  });

  it('zet de track & trace-link in de QR als de vervoerder er een geeft', () => {
    expect(qrPayload('CB267F3A9C21B4X', 'https://postnl.nl/tracktrace?b=3SXYZ')).toBe(
      'https://postnl.nl/tracktrace?b=3SXYZ',
    );
    expect(qrPayload('CB267F3A9C21B4X', null)).toBe('CBO:CB267F3A9C21B4X');
  });
});

describe('adres splitsen voor de vervoerder', () => {
  it('leest een Nederlands adres', () => {
    expect(splitAddress('Dorpsstraat 1\n1234 AB Amsterdam', 'NL')).toEqual({
      street: 'Dorpsstraat 1',
      postal: '1234AB',
      city: 'Amsterdam',
    });
  });

  it('leest een Duits adres', () => {
    expect(splitAddress('Hauptstraße 12\n10115 Berlin', 'DE')).toEqual({
      street: 'Hauptstraße 12',
      postal: '10115',
      city: 'Berlin',
    });
  });

  it('houdt een postbus en een toevoeging heel', () => {
    expect(splitAddress('Postbus 100\n5678 CD Voorbeeld', 'NL')).toMatchObject({
      street: 'Postbus 100',
      postal: '5678CD',
      city: 'Voorbeeld',
    });
    expect(splitAddress('Hauptstraße 12a\n10115 Berlin', 'DE')).toMatchObject({
      street: 'Hauptstraße 12a',
      city: 'Berlin',
    });
  });

  it('valt terug op de regels zelf als er geen postcode staat', () => {
    expect(splitAddress('Dorpsstraat 1\nAmsterdam', 'NL')).toEqual({
      street: 'Dorpsstraat 1 Amsterdam',
      postal: '',
      city: '',
    });
  });
});

describe('welke vervoerderkoppeling', () => {
  const keys = ['SHIPPING_PROVIDER', 'SENDCLOUD_PUBLIC_KEY', 'SENDCLOUD_SECRET_KEY', 'SENDCLOUD_SHIPMENT_ID', 'DP_PARTNER_URL', 'DP_PARTNER_KEY'];
  afterEach(() => {
    for (const key of keys) delete process.env[key];
  });

  it('gebruikt nooit een echte koppeling voor een testorder', () => {
    process.env.SENDCLOUD_PUBLIC_KEY = 'pk';
    process.env.SENDCLOUD_SECRET_KEY = 'sk';
    process.env.SENDCLOUD_SHIPMENT_ID = '12';
    expect(labelProvider('preview')).toBe('internal');
    expect(labelProvider('test')).toBe('internal');
    expect(labelProvider('live')).toBe('sendcloud');
  });

  it('valt terug op onze eigen label als er geen sleutels zijn', () => {
    expect(labelProvider('live')).toBe('internal');
    process.env.DP_PARTNER_URL = 'https://partner.example/api/labels';
    process.env.DP_PARTNER_KEY = 'token';
    expect(labelProvider('live')).toBe('deutschepost');
  });

  it('laat de omgeving de koppeling vastzetten', () => {
    process.env.SENDCLOUD_PUBLIC_KEY = 'pk';
    process.env.SENDCLOUD_SECRET_KEY = 'sk';
    process.env.SENDCLOUD_SHIPMENT_ID = '12';
    process.env.SHIPPING_PROVIDER = 'internal';
    expect(labelProvider('live')).toBe('internal');
    process.env.SHIPPING_PROVIDER = 'deutschepost';
    expect(labelProvider('live')).toBe('deutschepost');
  });
});

describe('de QR in het adresvenster van de brief', () => {
  const barcode = 'CB267F3A9C21B4X';
  const letter = {
    subject: 'Bezwaar tegen het besluit',
    body: 'Geachte heer, mevrouw,\n\nIk maak bezwaar.\n\nMet vriendelijke groet,\nJ. Jansen',
    senderName: 'J. Jansen',
    senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
    senderCountry: 'NL',
    recipientName: 'Gemeente Voorbeeld',
    recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
    recipientCountry: 'NL',
    locale: 'nl',
    barcode,
  };

  it('zet de QR rechtsonder in het venster en de code eronder', async () => {
    const [first] = await previewPages(letter);
    expect(first.qr).toEqual({ x: 88, y: 57, size: 15 });
    const code = first.lines.find((line) => line.text === barcode);
    expect(code).toBeTruthy();
    expect(code!.y).toBe(75);
    // De QR blijft binnen het venster van 90 × 45 mm op 20/45 mm.
    expect(first.qr!.x).toBeGreaterThanOrEqual(20);
    expect(first.qr!.x + first.qr!.size).toBeLessThanOrEqual(110);
    expect(first.qr!.y + first.qr!.size).toBeLessThanOrEqual(90);
  });

  it('schuift geen adresregel onder de QR', async () => {
    const [first] = await previewPages({
      ...letter,
      recipientName: 'Bundesministerium für Wirtschaft und Klimaschutz',
      recipientAddress: 'Hauptstraße 123a\nAufgang B, 3. Obergeschoss\n10115 Berlin',
      recipientCountry: 'DE',
    });
    const qr = first.qr!;
    // Punten naar millimeters, met de gemiddelde letterbreedte van Helvetica.
    const wide = (line: { text: string; size: number }) => line.size * 0.3528 * 0.5 * line.text.length;
    const collide = first.lines.filter(
      (line) =>
        line.text !== barcode &&
        line.y >= 45 &&
        line.y <= 90 &&
        line.x + wide(line) > qr.x - 1,
    );
    expect(collide.map((line) => line.text)).toEqual([]);
  });

  it('print een brief zonder code gewoon zonder QR', async () => {
    const [first] = await previewPages({ ...letter, barcode: null });
    expect(first.qr).toBeUndefined();
    expect(first.lines.some((line) => line.text === barcode)).toBe(false);
  });
});
