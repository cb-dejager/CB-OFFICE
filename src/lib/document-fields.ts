import type { Draft } from './drafts';
import type { Mailing, Profile, Contact } from './office';
import { TEMPLATES } from './templates';

const printKeys = [
  'body',
  'subject',
  'senderName',
  'senderAddress',
  'senderCountry',
  'recipientName',
  'recipientAddress',
  'recipientCountry',
  'locale',
] as const;
export function changesPrint(before: Draft, patch: Partial<Draft>) {
  return printKeys.some((key) => typeof patch[key] === 'string' && patch[key] !== before[key]);
}

const tokens = /\[([^\[\]\n]{1,75})\]/g;
const labels: Record<string, [string, string]> = {
  sender: ['Naam afzender', 'Name des Absenders'],
  recipient: ['Naam ontvanger', 'Name des Empfängers'],
  iban: ['IBAN', 'IBAN'],
  address: ['Adres', 'Adresse'],
  move: ['Nieuw adres', 'Neue Adresse'],
  number: ['Nummer', 'Nummer'],
  amount: ['Bedrag', 'Betrag'],
  job: ['Functie', 'Position'],
  date: ['Datum', 'Datum'],
  dob: ['Geboortedatum', 'Geburtsdatum'],
  description: ['Beschrijving', 'Beschreibung'],
  plate: ['Kenteken', 'Kennzeichen'],
  product: ['Product', 'Produkt'],
  issue: ['Probleem', 'Problem'],
  ref: ['Kenmerk', 'Aktenzeichen'],
  purpose: ['Doel', 'Zweck'],
  firm: ['Werkgever', 'Arbeitgeber'],
  city: ['Plaats', 'Ort'],
  period: ['Periode', 'Zeitraum'],
  personnel: ['Personeelsnummer', 'Personalnummer'],
  policy: ['Polisnummer', 'Policennummer'],
  insurance: ['Verzekeringsnummer', 'Versicherungsnummer'],
  promise: ['Afspraak / betaling', 'Vereinbarung / Zahlung'],
};
const aliases = new Map<string, string>();
for (const [key, translations] of Object.entries(labels)) {
  for (const term of translations) aliases.set(term.toLowerCase(), key);
}
export function tokenLabel(key: string, de: boolean) {
  return Object.hasOwn(labels, key) ? labels[key][de ? 1 : 0] : key.charAt(0).toUpperCase() + key.slice(1);
}
function fieldId(value: string, offset: number, source: string) {
  const id = value.trim().toLowerCase();
  if (/^(naam|name|je naam|uw naam|ihr name|afzender|absender)$/.test(id))
    return /geachte\s*$/i.test(source.slice(0, offset)) ? 'recipient' : 'sender';
  if (/^(instantie|ontvanger|empfänger)$/.test(id)) return 'recipient';
  return aliases.get(id) || id;
}
export function openFields(doc: Pick<Mailing, 'subject' | 'body'>) {
  const fields = new Set<string>();
  for (const source of [doc.subject || '', doc.body])
    for (const match of source.matchAll(tokens)) {
      const key = fieldId(match[1], match.index, source);
      if (key) fields.add(key);
    }
  return [...fields];
}
export function fillFields(doc: Draft, values: Map<string, string>): Partial<Draft> {
  function replace(source: string) {
    return source.replace(
      tokens,
      (token, raw: string, i: number) => values.get(fieldId(raw, i, source))?.trim() || token,
    );
  }
  return {
    subject: replace(doc.subject),
    title: replace(doc.title),
    body: replace(doc.body),
    ...(values.get('sender') && !doc.senderName.trim() ? { senderName: values.get('sender')!.trim() } : {}),
    ...(values.get('recipient') && !doc.recipientName.trim()
      ? { recipientName: values.get('recipient')!.trim() }
      : {}),
  };
}

// Match only our literal boilerplate. Free text must never be replaced by a language switch.
function valuesFor(pattern: string, actual: string, values: Map<string, string>) {
  const slots = [...pattern.matchAll(tokens)];
  if (!slots.length) return actual === pattern;
  let cursor = 0,
    previous = 0;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const prefix = pattern.slice(previous, slot.index);
    if (!actual.startsWith(prefix, cursor)) return false;
    cursor += prefix.length;
    previous = slot.index + slot[0].length;
    const delimiter = pattern.slice(previous, slots[i + 1]?.index);
    const end = delimiter ? actual.indexOf(delimiter, cursor) : actual.length;
    if (end < cursor) return false;
    const raw = actual.slice(cursor, end);
    const key = fieldId(slot[1], slot.index, pattern);
    if (raw !== slot[0]) {
      if (!raw || raw.length > 115 || /[\n\[\]]/.test(raw) || raw.trim() !== raw) return false;
      if (values.has(key) && values.get(key) !== raw) return false;
      values.set(key, raw);
    }
    cursor = end;
  }
  return actual.slice(cursor) === pattern.slice(previous);
}
function identify(doc: Draft) {
  if (!doc.body) return null;
  const de = doc.locale === 'de';
  for (const entry of TEMPLATES) {
    const collected = new Map<string, string>();
    const initialBody = de ? entry.bodyDe : entry.bodyNl;
    const initialSubject = de ? entry.subjectDe : entry.subjectNl;
    if (!valuesFor(initialSubject, doc.subject, collected) || !valuesFor(initialBody, doc.body, collected))
      continue;
    const check = fillFields({ ...doc, subject: initialSubject, body: initialBody }, collected);
    if (check.subject === doc.subject && check.body === doc.body) return { entry, collected, initialBody };
  }
  return null;
}
export function switchTemplate(doc: Draft, next: string): Partial<Draft> | null {
  if (next === doc.locale) return null;
  const known = identify(doc);
  if (!known) return null;
  const { entry, collected } = known;
  const de = doc.locale === 'de';
  const target = {
    ...doc,
    locale: next,
    subject: de ? entry.subjectNl : entry.subjectDe,
    body: de ? entry.bodyNl : entry.bodyDe,
  };
  if (collected.get('recipient') === 'heer, mevrouw') collected.delete('recipient');
  if (
    ['recipient', 'sender'].some(
      (key) =>
        collected.has(key) &&
        !openFields(target).includes(key) &&
        collected.get(key) !== doc[key === 'sender' ? 'senderName' : 'recipientName'],
    )
  )
    return null;
  if (!collected.has('recipient')) collected.set('recipient', doc.recipientName || 'heer, mevrouw');
  const applied = fillFields(target, collected);
  if ((applied.subject?.length || 0) > 240) return null;
  return {
    locale: next,
    subject: applied.subject,
    body: applied.body,
    title:
      doc.title === (de ? entry.titleDe : entry.titleNl) ? (de ? entry.titleNl : entry.titleDe) : doc.title,
  };
}

export function swapParty(
  doc: Draft,
  party: 'sender' | 'recipient',
  record?: Profile | Contact,
): string | null {
  const known = identify(doc);
  if (!known) return null;
  const { initialBody, collected } = known;
  if (party === 'sender') {
    const profile = record && 'fullName' in record ? record : null;
    // Never carry private values from another sender to an identified template.
    collected.set('sender', profile?.fullName || '');
    collected.set('dob', profile?.dob || '');
    collected.set('iban', profile?.iban || '');
  } else {
    const recipient = record && 'name' in record ? record : null;
    collected.set('recipient', recipient?.organization || recipient?.name || '');
  }
  return fillFields({ ...doc, body: initialBody }, collected).body || null;
}
