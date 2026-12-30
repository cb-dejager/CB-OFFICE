import { describe, expect, it } from 'vitest';
import {
  bodyLooksBroken,
  detectLanguage,
  extractReference,
  looksLikePageTitle,
  sanitizeAiDraft,
} from '@/lib/letter-guards';

const DUTCH_SOURCE =
  'Geachte heer, mevrouw, wij hebben uw brief van 3 maart ontvangen en het besluit bekeken.';
const GERMAN_SOURCE =
  'Sehr geehrte Damen und Herren, wir haben Ihren Brief erhalten und die Unterlagen geprüft. Der Bescheid ist nicht korrekt und die Frist ist zu kurz.';
const DUTCH_BODY =
  'Geachte heer, mevrouw,\n\nIk heb uw brief van 3 maart ontvangen. Ik ben het niet eens met het besluit en vraag om een nieuwe beoordeling van mijn dossier.\n\nMet vriendelijke groet,\nJ. Jansen';
const GERMAN_BODY =
  'Sehr geehrte Damen und Herren,\n\nich habe Ihren Brief vom 3. März erhalten. Ich bin mit dem Bescheid nicht einverstanden und bitte um eine neue Prüfung meiner Unterlagen.\n\nMit freundlichen Grüßen\nJ. Jansen';

describe('detectLanguage', () => {
  it('recognises Dutch and German prose', () => {
    expect(detectLanguage(DUTCH_SOURCE)).toBe('nl');
    expect(detectLanguage(GERMAN_SOURCE)).toBe('de');
  });

  it('stays neutral when the signals are balanced or absent', () => {
    expect(detectLanguage(' und  van ')).toBeNull();
    expect(detectLanguage('12345')).toBeNull();
  });
});

describe('looksLikePageTitle', () => {
  it('recognises copied page headers in both languages', () => {
    expect(looksLikePageTitle('Pagina 2 van 5')).toBe(true);
    expect(looksLikePageTitle('Seite 3 von 7')).toBe(true);
    expect(looksLikePageTitle('Page 1 of 4')).toBe(true);
    expect(looksLikePageTitle('Bezwaar tegen het besluit')).toBe(false);
  });
});

describe('extractReference', () => {
  it('pulls a reference out of Dutch and German labels', () => {
    expect(extractReference('Kenmerk: FA-27435 und weitere')).toBe('FA-27435');
    expect(extractReference('Aktenzeichen: 2026/4411')).toBe('2026/4411');
  });

  it('refuses language words, dates and noise', () => {
    expect(extractReference('Kenmerk: Duits')).toBeNull();
    expect(extractReference('Kenmerk: 12-03-2026')).toBeNull();
    expect(extractReference('Geen nummer in deze tekst')).toBeNull();
  });
});

describe('bodyLooksBroken', () => {
  it('rejects short bodies, subject echoes and short page-title copies', () => {
    expect(bodyLooksBroken('Kort.', 'Bezwaar')).toBe(true);
    expect(bodyLooksBroken(DUTCH_BODY, DUTCH_BODY)).toBe(true);
    expect(bodyLooksBroken('Pagina 1 van 2', 'Bezwaar')).toBe(true);
    expect(bodyLooksBroken(DUTCH_BODY, 'Bezwaar')).toBe(false);
  });

  it('holds the length floor at 80 characters', () => {
    // A 40-character answer looks fine to a human but is a truncated model reply.
    const short = 'Geachte heer, ik reageer op uw brief van 3 maart.';
    expect(short.length).toBeLessThan(80);
    expect(bodyLooksBroken(short, 'Bezwaar')).toBe(true);
    const long = `${short} Ik verzoek u het besluit opnieuw te beoordelen.`;
    expect(long.length).toBeGreaterThanOrEqual(80);
    expect(bodyLooksBroken(long, 'Bezwaar')).toBe(false);
  });

  it('keeps a truncated answer out of the returned draft', () => {
    const draft = sanitizeAiDraft({
      source: DUTCH_SOURCE,
      locale: 'nl',
      senderName: 'J. Jansen',
      subject: 'Bezwaar tegen het besluit',
      body: 'Geachte heer, ik reageer op uw brief van 3 maart.',
    });
    expect(draft.body).toContain('[Vul hier je antwoord in.]');
  });
});

describe('sanitizeAiDraft', () => {
  const base = { source: DUTCH_SOURCE, locale: 'nl' as const, senderName: 'J. Jansen' };

  it('keeps a usable draft in the language of the source document', () => {
    const draft = sanitizeAiDraft({ ...base, subject: 'Bezwaar tegen het besluit', body: DUTCH_BODY });
    expect(draft.subject).toBe('Bezwaar tegen het besluit');
    expect(draft.body).toBe(DUTCH_BODY);
  });

  it('strips a subject label the model echoed', () => {
    const draft = sanitizeAiDraft({ ...base, subject: 'Onderwerp: Bezwaar', body: DUTCH_BODY });
    expect(draft.subject).toBe('Bezwaar');
  });

  it('replaces a page title used as subject', () => {
    const draft = sanitizeAiDraft({ ...base, subject: 'Pagina 2 van 5', body: DUTCH_BODY });
    expect(draft.subject).toBe('Reactie op uw brief');
  });

  it('answers in the document language even when the UI locale differs', () => {
    const draft = sanitizeAiDraft({
      source: GERMAN_SOURCE,
      locale: 'nl',
      senderName: 'J. Jansen',
      subject: 'Bezwaar tegen het besluit',
      body: DUTCH_BODY,
    });
    expect(draft.subject).toBe('Antwort auf Ihr Schreiben');
    expect(draft.body).toContain('Sehr geehrte Damen und Herren,');
    expect(draft.body).not.toContain('Met vriendelijke groet');
    expect(draft.body).toContain('J. Jansen');
  });

  it('falls back to a labelled placeholder body instead of an empty answer', () => {
    const draft = sanitizeAiDraft({ ...base, subject: 'Bezwaar', body: '' });
    expect(draft.body).toContain('Geachte heer/mevrouw,');
    expect(draft.body).toContain('[Vul hier je antwoord in.]');
    expect(draft.body).toContain('Met vriendelijke groet,');
    expect(draft.body).toContain('J. Jansen');
  });

  it('uses a German fallback with the sender name for a German source', () => {
    const draft = sanitizeAiDraft({
      source: GERMAN_SOURCE,
      locale: 'nl',
      senderName: 'J. Jansen',
      subject: 'Kurze Antwort',
      body: 'Zu kurz.',
    });
    expect(draft.body).toContain('Mit freundlichen Grüßen');
    expect(draft.body).toContain('J. Jansen');
  });
});
