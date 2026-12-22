/**
 * Conservative hints only. A label is required and output always needs human
 * confirmation. Unlabelled, incomplete or ambiguous blocks are left empty.
 */
export type AddressHints = { sender: string | null; recipient: string | null };

export function labelledAddressHints(text: string): AddressHints {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim());
  const find = (label: RegExp): string | null => {
    const matches = lines.flatMap((line, index) => label.test(line) ? [index] : []);
    if (matches.length !== 1) return null;
    const start = matches[0];
    const first = lines[start].replace(label, "").trim();
    const parts: string[] = first ? [first] : [];
    for (let i = start + 1; i < lines.length && parts.length < 4; i++) {
      const line = lines[i];
      if (!line || /^(?:absender|empf[aä]nger|sender|recipient|verzender|ontvanger)\s*:/i.test(line)) break;
      parts.push(line);
      if (/\b\d{5}\s+\S/.test(line)) break;
    }
    // Require a German postcode and at least name, street and city lines.
    if (parts.length < 3 || !/\b\d{5}\s+\S/.test(parts[parts.length - 1])) return null;
    return parts.join("\n");
  };
  return {
    sender: find(/^(?:absender|sender|verzender)\s*:/i),
    recipient: find(/^(?:empf[aä]nger|recipient|ontvanger)\s*:/i),
  };
}

/** Splits a "name / street / postcode city" block; null unless it is a complete German address. */
export function parseAddressHint(block: string | null | undefined): { name: string; street: string; postalCode: string; city: string } | null {
  const lines = (block ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length < 3) return null;
  const locality = lines[lines.length - 1].match(/^(\d{5})\s+(.+)$/);
  if (!locality) return null;
  return { name: lines.slice(0, -2).join(", "), street: lines[lines.length - 2], postalCode: locality[1], city: locality[2] };
}
