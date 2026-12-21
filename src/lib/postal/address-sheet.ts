import { jsPDF } from "jspdf";

/** A separate experimental address sheet, not a final letter or print proof. */
export class AddressSheetError extends Error {
  constructor(public readonly code: "empty" | "too_many_lines" | "unsupported_characters" | "line_too_long") {
    super(code);
  }
}

type AddressInput = { senderAddress: string; recipientAddress: string };

function addressLines(value: string): string[] {
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (!text) throw new AddressSheetError("empty");
  // The bundled PDF standard font supports only a limited character set. Reject
  // rather than silently substituting characters or reordering bidirectional text.
  if (!/^[\x20-\x7e\xa0-\xff\n]+$/.test(text)) throw new AddressSheetError("unsupported_characters");
  const lines = text.split("\n").map((line) => line.trim());
  if (lines.length > 6) throw new AddressSheetError("too_many_lines");
  if (lines.some((line) => !line)) throw new AddressSheetError("empty");
  return lines;
}

/**
 * Create one A4 portrait PDF using the exact displayed address lines. It contains
 * no letter pages and does not validate deliverability, paper folds or postage.
 * Address text is never truncated, wrapped, compressed or replaced.
 */
export function createAddressSheet({ senderAddress, recipientAddress }: AddressInput): Uint8Array {
  const sender = addressLines(senderAddress);
  const recipient = addressLines(recipientAddress);
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  pdf.setProperties({ title: "Address sheet", creator: "PostAI" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  // Sender has 65 mm of width, recipient 85 mm. Six lines fit the allocated
  // vertical space. All measurements use the same font as output.
  if (sender.some((line) => pdf.getTextWidth(line) > 65) || recipient.some((line) => pdf.getTextWidth(line) > 85)) {
    throw new AddressSheetError("line_too_long");
  }
  pdf.setFontSize(8);
  pdf.text("Absender / Verzender", 125, 11, { baseline: "top" });
  pdf.text("Empfaenger / Ontvanger", 20, 42, { baseline: "top" });
  pdf.setFontSize(10);
  for (const [index, line] of sender.entries()) pdf.text(line, 125, 16 + index * 4.5, { baseline: "top" });
  for (const [index, line] of recipient.entries()) pdf.text(line, 20, 47 + index * 5, { baseline: "top" });
  return new Uint8Array(pdf.output("arraybuffer"));
}
