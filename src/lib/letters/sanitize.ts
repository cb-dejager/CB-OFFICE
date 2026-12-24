import type { AiLetter } from "@/lib/letters/ai";

/**
 * Deterministic guardrails for model-generated letter fields. Small local
 * models sometimes echo an address as the reference, repeat the document title
 * as subject/body or answer in the wrong language. These checks run after
 * every generation so broken extractions never reach the user's preview.
 */

const STREET_WORDS = /(straat|weg|laan|plein|gracht|singel|dreef|kai|steiger|kade|dam|markt|hof|park|ring|boulevard|chaussee|allee|ufer|platz|gasse|straße|strasse|str\.|weg\b)/i;
const NL_POSTCODE = /\b\d{4}\s?[A-Z]{2}\b/;
const DE_POSTCODE = /\b\d{5}\s+[A-Za-zÄÖÜäöüß]/;
const PAGE_TITLE = /(?:\bpagina|\bseite)\s*\d+\s*(?:van|von)\s*\d+/i;
const REFERENCE_LABEL = /(?:kenmerk|dossier(?:nummer)?|zaaknummer|referentie(?:nummer)?|klant(?:nummer|nr)?|akte(?:n)?zeichen|kunden(?:nummer|nr)|geschäftszeichen|vat\s*nr\.?|debiteurennummer|contractnummer|polisnummer|verzekeringsnummer)\s*[:#.]?\s*([A-Za-z0-9][A-Za-z0-9 .\-\/]{2,28})/i;
const SUBJECT_HINT = /(factuur|rechnung|brief|schreiben|bescheid|beschluss|beschikking|aanmaning|mahnung|herinnering|erinnerung|polis|police|overeenkomst|vertrag|kennisgeving|mitteilung|verzoek|antrag|opgave|erklärung|nota|abrechnung|jaaropgave|steuerbescheid)/i;

/** An address is never a valid reference/kenmerk. */
export function looksLikeAddress(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return (NL_POSTCODE.test(v) || DE_POSTCODE.test(v)) && STREET_WORDS.test(v);
}

/** Pulls a real reference (kenmerk/klantnummer/…) out of the document text. */
export function extractReferenceFromText(text: string): string | null {
  const match = REFERENCE_LABEL.exec(text);
  if (!match) return null;
  const value = match[1].trim().replace(/[.,;:]+$/, "");
  if (value.length < 3 || looksLikeAddress(value)) return null;
  return value.slice(0, 60);
}

export function looksLikePageTitle(value: string): boolean {
  return PAGE_TITLE.test(value);
}

function deriveSubject(text: string, locale: "nl" | "de"): string {
  const lines = text.split(/\n/).map((l) => l.trim()).filter((l) => l.length >= 6 && l.length <= 120);
  const candidate = lines.find((l) => SUBJECT_HINT.test(l) && !PAGE_TITLE.test(l));
  if (candidate) {
    const cleaned = candidate.replace(PAGE_TITLE, "").replace(/\s{2,}/g, " ").trim();
    if (cleaned.length >= 6) return cleaned.slice(0, 95);
  }
  return locale === "de" ? "Antwort auf Ihr Schreiben" : "Reactie op uw brief";
}

function documentIsGerman(text: string): boolean | null {
  const lower = ` ${text.toLowerCase()} `;
  const deWords = [" und ", " der ", " die ", " das ", " sie ", " ihr ", " nicht ", " bitte ", " sehr geehrte"];
  const nlWords = [" en ", " het ", " van ", " uw ", " niet ", " graag ", " geachte", " brief"];
  const de = deWords.filter((w) => lower.includes(w)).length;
  const nl = nlWords.filter((w) => lower.includes(w)).length;
  if (de === nl) return null;
  return de > nl;
}

function buildFallbackBody(input: { subject: string; reference: string; name: string; locale: "nl" | "de" }): string {
  const { subject, reference, name, locale } = input;
  if (locale === "de") {
    return [
      "Sehr geehrte Damen und Herren,",
      reference ? `vielen Dank für Ihr Schreiben zum Betreff „${subject}“ (Aktenzeichen: ${reference}).` : `vielen Dank für Ihr Schreiben zum Betreff „${subject}“.`,
      "[Ergänzen Sie hier Ihre Antwort.]",
      "Mit freundlichen Grüßen",
      name || "Ihr Name",
    ].join("\n\n");
  }
  return [
    "Geachte heer/mevrouw,",
    reference ? `hartelijk dank voor uw brief met betrekking tot ${subject} (kenmerk: ${reference}).` : `hartelijk dank voor uw brief met betrekking tot ${subject}.`,
    "[Vul hier je antwoord in.]",
    "Met vriendelijke groet,",
    name || "Je naam",
  ].join("\n\n");
}

/** True when the body is empty, a page-title echo or just repeats the subject. */
export function briefLooksBroken(brief: string, subject: string): boolean {
  const b = brief.trim();
  if (b.length < 40) return true;
  if (subject.trim() && b === subject.trim()) return true;
  if (looksLikePageTitle(b) && b.length < 140) return true;
  return false;
}

export function sanitizeGeneratedLetter(input: {
  letter: AiLetter;
  documentText: string;
  locale: "nl" | "de";
  senderName: string;
}): AiLetter {
  const letter = { ...input.letter };
  const docText = input.documentText ?? "";
  const germanDoc = docText ? documentIsGerman(docText) : null;
  // Field language follows the document when it is clearly Dutch/German.
  const locale: "nl" | "de" = germanDoc === null ? input.locale : germanDoc ? "de" : "nl";

  // 1. Reference: never an address; recover a real one from the document.
  if (looksLikeAddress(letter.referentie)) {
    letter.referentie = extractReferenceFromText(docText) ?? "";
  } else if (!letter.referentie.trim() && docText) {
    letter.referentie = extractReferenceFromText(docText) ?? "";
  }

  // 2. Subject: never a literal "Pagina X van Y" document title.
  if (looksLikePageTitle(letter.onderwerp) || (letter.onderwerp.trim() && letter.onderwerp.trim() === letter.brief_inhoud.trim())) {
    letter.onderwerp = deriveSubject(docText, locale);
  }

  // 3. Body: never empty, a page-title echo or a copy of the subject.
  if (briefLooksBroken(letter.brief_inhoud, letter.onderwerp)) {
    letter.brief_inhoud = buildFallbackBody({
      subject: letter.onderwerp || deriveSubject(docText, locale),
      reference: letter.referentie,
      name: input.senderName,
      locale,
    });
  }

  return letter;
}
