/**
 * Internal mail barcode: CB<YY>-<6 digit sequence><check digit>, e.g. CB26-0048194.
 * The check digit is Luhn (Mod 10) over year AND sequence, so a mistyped year is caught too.
 */
export const BARCODE_PATTERN = /^CB(\d{2})-(\d{6})(\d)$/;
export const MAX_SEQUENCE = 999_999;

export function luhnCheckDigit(digits: string): number {
  let total = 0;
  for (let i = 0; i < digits.length; i++) {
    let value = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) value = value * 2 > 9 ? value * 2 - 9 : value * 2;
    total += value;
  }
  return (10 - (total % 10)) % 10;
}

export function formatBarcode(year: number, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > MAX_SEQUENCE) throw new RangeError("barcode_sequence_exhausted");
  const yy = String(year % 100).padStart(2, "0");
  const number = String(sequence).padStart(6, "0");
  return `CB${yy}-${number}${luhnCheckDigit(yy + number)}`;
}

export function isValidBarcode(value: string): boolean {
  const match = BARCODE_PATTERN.exec(value);
  return !!match && luhnCheckDigit(match[1] + match[2]) === Number(match[3]);
}

/**
 * Cleans up scanner or keyboard input. A keyboard-wedge scanner configured for US
 * layout on a German/Dutch PC can turn "-" into "/", "ß" or "'", so the separator is forgiven.
 */
export function normalizeScannedBarcode(input: string): string {
  return input.trim().toUpperCase().replace(/^(CB\d{2})(?:SS|[^0-9A-Z])?(\d{7})$/, "$1-$2"); // "ß" upper-cases to "SS"
}

/** For the phase-2 ingest worker: all valid codes in OCR text, without duplicates. */
export function findBarcodes(text: string): string[] {
  return [...new Set((text.match(/CB\d{2}-\d{7}(?!\d)/g) ?? []).filter(isValidBarcode))];
}
