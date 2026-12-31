// Elk poststuk krijgt een eigen code, zodat de printkamer, de vervoerder en de
// klant hetzelfde ding bedoelen. De code is kort genoeg om onder een streepjes-
// of QR-code te zetten en heeft een controleletter: een typefout valt op
// voordat iemand een verkeerd poststuk opstuurt.
const ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // zonder I en O: die lees je verkeerd

/** Luhn-mod-36: de standaardcontrole voor alfanumerieke codes (o.a. bij GS1). */
export function checkLetter(base: string): string {
  let factor = 2;
  let sum = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    const value = ALPHABET.indexOf(base[i]);
    if (value < 0) throw new Error('invalid barcode character');
    const addend = factor * value;
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(addend / 36) + (addend % 36);
  }
  return ALPHABET[(36 - (sum % 36)) % 36];
}

/** `CB` + jaartal + de willekeurige tien tekens van het ordernummer + controleletter. */
export function barcodeFor(orderNumber: string, createdAt: Date): string {
  const clean = orderNumber
    .replace(/[^0-9A-Za-z]/g, '')
    .toUpperCase()
    // Ons alfabet kent geen I en O; een ordernummer dat ze toch bevat blijft
    // bruikbaar door ze op 1 en 0 af te beelden.
    .replaceAll('I', '1')
    .replaceAll('O', '0');
  const unique = clean.slice(-10).padEnd(10, '0');
  const year = String(createdAt.getUTCFullYear()).slice(-2);
  const base = `CB${year}${unique}`;
  return base + checkLetter(base);
}

export function validBarcode(code: string): boolean {
  if (!/^CB\d{2}[0-9A-Z]{11}$/.test(code)) return false;
  return checkLetter(code.slice(0, -1)) === code.at(-1);
}

/**
 * Wat er in de QR staat. Met een track & trace-link van de vervoerder is dat de
 * link die de klant ook verwacht; zonder (gewone brief) is het de code zelf,
 * voor de sorteermachine en de printkamer.
 */
export function qrPayload(barcode: string, trackingUrl?: string | null): string {
  return trackingUrl?.trim() || `CBO:${barcode}`;
}
