/**
 * Conservative hints only. A label is required and output always needs human
 * confirmation. Unlabelled, incomplete or ambiguous blocks are left empty.
 *
 * Supports both Dutch (1234 AB) and German (12345) postcodes so addresses can be
 * pulled from uploaded letters and documents in either language.
 */

export type Country = "NL" | "DE";

/** Dutch 1234 AB / 1234AB or German 12345 postcode, captured with the rest of the locality line. */
const POSTAL_RE = /^(?:([1-9]\d{3}\s?[A-Z]{2})|((\d{5})))\s+(.+)$/i;
/** A new sender or recipient label ends the current candidate block. */
const LABEL_RE = /^(?:absender|afzender|empf[aä]nger|sender|recipient|verzender|ontvanger)\s*:/i;

export function countryFromPostcode(postalCode: string | null | undefined): Country | null {
  if (!postalCode) return null;
  if (/^\d{5}$/.test(postalCode.trim())) return "DE";
  if (/^[1-9]\d{3}\s?[A-Z]{2}$/i.test(postalCode.trim())) return "NL";
  return null;
}

export type AddressHints = { sender: string | null; recipient: string | null };

export function labelledAddressHints(text: string): AddressHints {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim());
  const postalCityLine = (line: string) =>
    /(?:\b\d{5}\s+\S|\b\d{4}\s?[A-Z]{2}\s+\S)/i.test(line);
  const find = (label: RegExp): string | null => {
    const matches = lines.flatMap((line, index) => (label.test(line) ? [index] : []));
    if (matches.length !== 1) return null;
    const start = matches[0];
    const first = lines[start].replace(label, "").trim();
    const parts: string[] = first ? [first] : [];
    for (let i = start + 1; i < lines.length && parts.length < 4; i++) {
      const line = lines[i];
      if (!line || LABEL_RE.test(line)) break;
      parts.push(line);
      if (postalCityLine(line)) break;
    }
    // Require a labelled, complete-looking address; the result remains a user-verified hint.
    if (parts.length < 3 || !postalCityLine(parts[parts.length - 1])) return null;
    return parts.join("\n");
  };
  return {
    sender: find(/^(?:absender|afzender|sender|verzender)\s*:/i),
    recipient: find(/^(?:empf[aä]nger|recipient|ontvanger)\s*:/i),
  };
}

export type ParsedAddress = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  country: Country;
};

/** Splits a "name / street / postcode city" block; null unless it is a complete Dutch or German address. */
export function parseAddressHint(
  block: string | null | undefined,
): ParsedAddress | null {
  const lines = (block ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length < 3) return null;
  const locality = lines[lines.length - 1].match(POSTAL_RE);
  if (!locality) return null;
  const postalCode = (locality[1] ?? locality[3]).replace(/\s+/, " ").toUpperCase();
  const city = locality[4].trim();
  const country = countryFromPostcode(postalCode) ?? "DE";
  return {
    name: lines.slice(0, -2).join(", "),
    street: lines[lines.length - 2],
    postalCode,
    city,
    country,
  };
}

/** Convenience: parse both labelled blocks in one call. */
export function extractAddresses(text: string): {
  sender: ParsedAddress | null;
  recipient: ParsedAddress | null;
} {
  const hints = labelledAddressHints(text);
  return {
    sender: parseAddressHint(hints.sender),
    recipient: parseAddressHint(hints.recipient),
  };
}
