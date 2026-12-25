import { addressOf, isDay, type Profile, type Contact, type Mailing } from './office';
import { TEMPLATES } from './templates';

export const draftDefaults = {
  title: '',
  subject: '',
  body: '',
  senderName: '',
  senderAddress: '',
  senderCountry: 'NL',
  recipientName: '',
  recipientAddress: '',
  recipientCountry: 'NL',
  profileId: '',
  contactId: '',
  locale: 'nl',
  kind: 'letter',
  deadlineHint: '',
  signature: '',
};
export type Draft = typeof draftDefaults;
export function normalizeDraft(input: Record<string, unknown>) {
  const draft = { ...draftDefaults };
  for (const key of Object.keys(draft) as (keyof Draft)[]) {
    const val = input[key];
    if (typeof val === 'string') draft[key] = val.replaceAll('\u0000', '').trim();
  }
  draft.locale = draft.locale === 'de' ? 'de' : 'nl';
  draft.kind = draft.kind === 'form' ? 'form' : 'letter';
  draft.recipientCountry = draft.recipientCountry === 'DE' ? 'DE' : 'NL';
  draft.senderCountry = draft.senderCountry === 'DE' ? 'DE' : 'NL';
  if (!draft.title) draft.title = draft.subject || (draft.locale === 'de' ? 'Neuer Brief' : 'Nieuwe brief');
  return draft;
}
export function senderFields(profile?: Profile) {
  return {
    profileId: profile?.id || '',
    senderName: profile?.fullName || '',
    senderAddress: profile ? addressOf(profile) : '',
    senderCountry: profile?.country || 'NL',
  };
}
export function recipientFields(contact?: Contact) {
  return {
    contactId: contact?.id || '',
    recipientName: contact?.organization || contact?.name || '',
    recipientAddress: contact ? addressOf(contact) : '',
    recipientCountry: contact?.country || 'NL',
  };
}
export function fromTemplate(id: string, locale: string, profile?: Profile, contact?: Contact) {
  const template = TEMPLATES.find((item) => item.id === id);
  if (!template) return {};
  const de = locale === 'de';
  let body = de ? template.bodyDe : template.bodyNl;
  if (contact)
    body = body.replace(/^Geachte \[(naam|instantie)\]/i, `Geachte ${contact.organization || contact.name}`);
  if (profile?.fullName) {
    const fullName = profile.fullName;
    body = body.replace(/\[(?:naam|name)\]/gi, (match, i) =>
      i < 15 && body.startsWith('Geachte') ? match : fullName,
    );
    if (profile.iban) body = body.replace(/\[iban\]/gi, profile.iban);
    if (profile.dob) body = body.replace(/\[(?:geboortedatum|geburtsdatum)\]/gi, profile.dob);
  }
  return {
    title: de ? template.titleDe : template.titleNl,
    subject: de ? template.subjectDe : template.subjectNl,
    body,
    kind: template.category === 'Formulier' ? 'form' : 'letter',
    locale,
  };
}
export function completeAddress(doc: Mailing) {
  return [doc.senderName, doc.recipientName, doc.senderAddress, doc.recipientAddress, doc.body].every(
    (value) => !!value?.trim(),
  );
}

export function explicitDate(text: string) {
  const match =
    /(?:uiterlijk|voor|bis(?: zum| spätestens)?|am|deadline|datum|frist)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i.exec(
      text,
    );
  if (!match) return '';
  const iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return isDay(iso) ? iso : '';
}
export type DraftInput = { instruction: string; source: string; senderName: string; locale: string };

// These are labelled example templates, not a substitute for a model response.
export function exampleDraft({ locale, source, instruction, senderName }: DraftInput) {
  const de = locale === 'de';
  const name = senderName || (de ? '[Ihr Name]' : '[Je naam]');
  const about = /(?:betreft|betreff|onderwerp)\s*:\s*(.{3,80})/i.exec(source)?.[1]?.trim();
  const reference = /(?:kenmerk|aktenzeichen|referentie|referenz)\s*:\s*([\w\-/.]+)/i.exec(source)?.[1];
  const extended = /(uitstel|verleng|verlänger|aufschub|mehr zeit)/i.test(instruction);
  const templateId = /bezwaar|einspruch/i.test(instruction)
    ? 'bezwaar-belasting'
    : /opzeg|kündig/i.test(instruction)
      ? 'huur-opzegging'
      : /klacht|beschwerde/i.test(instruction)
        ? 'klacht'
        : /verhuis|adreswijzig|adressänder/i.test(instruction)
          ? 'adreswijziging'
          : '';
  const template = fromTemplate(templateId, locale);
  const duration = /(?:twee|zwei|2)\s*(?:weken|wochen)/i.test(instruction)
    ? de
      ? ' um zwei Wochen'
      : ' van twee weken'
    : '';
  const subject =
    (template.subject ||
      (extended
        ? de
          ? 'Bitte um Fristverlängerung'
          : 'Verzoek om uitstel'
        : about
          ? (de ? 'Antwort: ' : 'Reactie: ') + about
          : de
            ? 'Antwort auf Ihr Schreiben'
            : 'Reactie op uw brief')) + (reference ? ` · ${reference}` : '');
  const message = extended
    ? de
      ? `Hiermit bitte ich um eine Fristverlängerung${duration}, damit ich die erforderlichen Unterlagen vollständig einreichen kann.`
      : `Hierbij verzoek ik u om uitstel${duration} zodat ik de benodigde documenten volledig kan aanleveren.`
    : instruction ||
      (de
        ? 'Ich bitte um eine schriftliche Rückmeldung zu den nächsten Schritten.'
        : 'Graag ontvang ik een schriftelijke toelichting op de volgende stappen.');
  const body = template.body
    ? template.body.replace(/\[(naam|name)\]$/i, name)
    : de
      ? `Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihr Schreiben${about ? ' zum Thema „' + about + '“' : ''}.\n\n${message}\n\nBitte bestätigen Sie mir den Eingang dieser Nachricht.\n\nMit freundlichen Grüßen\n${name}`
      : `Geachte heer, mevrouw,\n\nHartelijk dank voor uw brief${about ? ' over ' + about : ''}.\n\n${message}\n\nWilt u de ontvangst van deze brief bevestigen?\n\nMet vriendelijke groet,\n${name}`;
  return { subject, body, deadlineHint: explicitDate(source + ' ' + instruction), demo: true };
}
