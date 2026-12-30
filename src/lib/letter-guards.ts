// Deterministische naloop-guards voor AI-gegenereerde conceptbrieven.
// Het model is niet te vertrouwen met velden: het verzint ontvangers, lult
// documenttitels na en mengt talen. Alles hier onder is harde, testbare code.
// Zelfde principe als de live-sanitizer, uitgebreid met taal- en body-eisen.

export type LetterLocale = 'nl' | 'de';

const PAGE_TITLE = /(?:\bpagina|\bseite|\bpage)\s*\d+\s*(?:van|von|of)\s*\d+/i;
const LABEL_PREFIX = /^(?:onderwerp|betreff|subject|betr\.?)[:\s-]+/i;
const MIN_BODY = 80;

/** Kenmerk/dossiernummer uit vrije tekst, of null. Zelfde vorm als live. */
const REFERENCE_LABEL =
  /(?:kenmerk|dossier(?:nummer)?|zaaknummer|referentie(?:nummer)?|klant(?:nummer|nr)?|akte(?:n)?zeichen|zeichen|kunden(?:nummer|nr)|geschäftszeichen)\s*[:#.]?\s*([A-Za-z0-9][A-Za-z0-9 .\-\/]{2,40})/i;

export function looksLikePageTitle(value: string): boolean {
  return PAGE_TITLE.test(value.trim());
}

export function extractReference(text: string): string | null {
  const match = REFERENCE_LABEL.exec(text);
  if (!match) return null;
  let value = match[1].trim().replace(/[.,;:]+$/, '');
  // Knip op verbindingswoorden: "FA-27435 und weitere" → "FA-27435".
  value = value.split(/\s+(?:und|en|oder|of|voor|van|für|fuer|mit)\b/i)[0].trim();
  value = value.replace(/[.,;:]+$/, '');
  if (value.length < 3) return null;
  // Een taalwoord, datum of pagina-aanduiding is nooit een kenmerk.
  if (/^(nederlands?|duits(?:land)?|englisch|deutsch|dutch|german|french|nl|de)$/i.test(value)) return null;
  if (/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(value)) return null;
  return value.slice(0, 60);
}

/** Grof taalsignaal: Duits vs Nederlands op veelvoorkomende woorden. */
export function detectLanguage(text: string): LetterLocale | null {
  const lower = ` ${text.toLowerCase()} `;
  const de = [' und ', ' der ', ' die ', ' das ', ' sie ', ' nicht ', ' bitte ', ' sehr geehrte', ' mit freundlichen', ' größe'].filter(
    (w) => lower.includes(w),
  ).length;
  const nl = [' en ', ' het ', ' van ', ' uw ', ' niet ', ' geachte', ' hartelijk', ' met vriendelijke', ' groet'].filter(
    (w) => lower.includes(w),
  ).length;
  if (de === nl) return null;
  return de > nl ? 'de' : 'nl';
}

/** Korter uitgelijnd dan verwacht, echo van onderwerp of titel. */
export function bodyLooksBroken(body: string, subject: string): boolean {
  const b = body.trim();
  if (b.length < MIN_BODY) return true;
  if (subject.trim() && b === subject.trim()) return true;
  if (looksLikePageTitle(b) && b.length < 160) return true;
  return false;
}

function mismatch(a: LetterLocale | null, b: LetterLocale | null): boolean {
  return a !== null && b !== null && a !== b;
}

/** Veilige fallback wanneer de AI geen bruikbare brief kan leveren. */
function fallbackBody(locale: LetterLocale, senderName: string): string {
  if (locale === 'de')
    return [
      'Sehr geehrte Damen und Herren,',
      'Vielen Dank für Ihr Schreiben. [Ergänzen Sie hier Ihre Antwort.]',
      'Mit freundlichen Grüßen',
      senderName || 'Ihr Name',
    ].join('\n\n');
  return [
    'Geachte heer/mevrouw,',
    'Hartelijk dank voor uw brief. [Vul hier je antwoord in.]',
    'Met vriendelijke groet,',
    senderName || 'Je naam',
  ].join('\n\n');
}

export type SanitizedDraft = { subject: string; body: string };

/**
 * Past na elke AI-generatie toe. Garantie:
 * - onderwerp is nooit een pagina-titel of gelijk aan de body;
 * - body is nooit leeg, titel-echo of onderwerp-kopie;
 * - antwoord volgt de taal van het document (niet de UI-taal);
 * - taalmix (Nederlands proza naar een Duitse instantie of omgekeerd) wordt vervangen
 *   door een veilige, herkenbare fallback in de juiste taal.
 */
export function sanitizeAiDraft(input: {
  subject: string;
  body: string;
  source: string;
  locale: LetterLocale;
  senderName: string;
}): SanitizedDraft {
  const { source, senderName } = input;
  const docLang = source.trim() ? detectLanguage(source) : null;
  const wanted: LetterLocale = docLang ?? input.locale;

  let subject = input.subject.replace(LABEL_PREFIX, '').trim().slice(0, 240);
  let body = input.body.trim();

  const fallbackSubject = (lang: LetterLocale) => (lang === 'de' ? 'Antwort auf Ihr Schreiben' : 'Reactie op uw brief');

  if (looksLikePageTitle(subject) || mismatch(subject ? detectLanguage(subject) : null, docLang)) {
    subject = fallbackSubject(wanted);
  }

  // Body-taalfout of gebrekkig → fallback in de juiste taal.
  const bodyLang = body ? detectLanguage(body) : null;
  if (bodyLooksBroken(body, subject) || mismatch(bodyLang, docLang)) {
    return { subject: subject || fallbackSubject(wanted), body: fallbackBody(wanted, senderName) };
  }

  if (!subject || subject === body) subject = fallbackSubject(wanted);
  return { subject, body };
}
