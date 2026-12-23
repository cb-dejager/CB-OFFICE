/**
 * Conservative hints only. A label is required and output always needs human
 * confirmation. Unlabelled, incomplete or ambiguous blocks are left empty.
 */
export type AddressHints = { sender: string | null; recipient: string | null };

export function labelledAddressHints(text: string): AddressHints {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim());
  const postalCityLine = (line: string) =>
    /(?:\b\d{5}\s+\S|\b\d{4}\s?[A-Z]{2}\s+\S)/i.test(line);
  const find = (label: RegExp): string | null => {
    const matches = lines.flatMap((line, index) => label.test(line) ? [index] : []);
    if (matches.length !== 1) return null;
    const start = matches[0];
    const first = lines[start].replace(label, "").trim();
    const parts: string[] = first ? [first] : [];
    for (let i = start + 1; i < lines.length && parts.length < 4; i++) {
      const line = lines[i];
      if (!line || /^(?:absender|afzender|empf[aä]nger|sender|recipient|verzender|ontvanger)\s*:/i.test(line)) break;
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
