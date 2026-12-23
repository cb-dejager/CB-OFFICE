/** Writes the calibration sheet and a sample court letter (fictitious data) to docs/mail/. */
import { mkdir, writeFile } from "node:fs/promises";
import { formatBarcode } from "../src/lib/mail/barcode";
import { calibrationHtml } from "../src/lib/mail/calibration";
import { checkLetterRules, letterHtml, mailItemSchema } from "../src/lib/mail/letter";
import { closeRenderer, letterFonts, renderPdf } from "../src/lib/mail/render";

async function main() {
  const fonts = await letterFonts();
  const barcode = formatBarcode(2026, 4819);
  const input = mailItemSchema.parse({
    recipient_type: "court",
    recipient_lines: ["Amtsgericht Musterstadt", "Zivilabteilung", "Gerichtsstraße 1", "12345 Musterstadt"],
    reference: "12 C 345/26",
    deadline_date: "2027-01-15",
    sender: { name: "Erika Muster", street: "Beispielweg 7", postal_code: "15230", city: "Frankfurt (Oder)", phone: "0335 000000", email: "erika@example.test" },
    vermerke: ["Einschreiben"],
    subject: "Klageerwiderung",
    paragraphs: ["dies ist ein Musterschreiben mit erfundenen Angaben. Es dient ausschließlich der Prüfung von Layout und Druck.", "Bitte bestätigen Sie den Eingang dieses Schreibens."],
    signer_name: "Erika Muster",
    attachments: ["Kopie der Klageschrift"],
  });
  checkLetterRules(input);
  await mkdir("docs/mail", { recursive: true });
  await writeFile("docs/mail/kalibratie-din5008-b.pdf", await renderPdf(calibrationHtml(barcode, fonts)));
  await writeFile("docs/mail/voorbeeld-amtsgericht.pdf", await renderPdf(letterHtml(input, barcode, "2026-12-23", fonts)));
  await closeRenderer();
}
void main();
