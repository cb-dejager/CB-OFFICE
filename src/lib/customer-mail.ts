import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { euros, postCarrier } from './post';
import { businessContact, supportSite } from './office-contact';

type Receipt = {
  id: string;
  number: string;
  country: string;
  locale: 'nl' | 'de';
  amount: number | null;
  tracking: string | null;
};

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

let images: Promise<{ logo: Buffer; robot: Buffer } | null> | undefined;
function inlineBrand() {
  // Fixed, local paths only. The mailer itself is not allowed to open arbitrary paths or URLs.
  const asset = (file: string) => readFile(join(process.cwd(), 'public', 'logo', file));
  return (images ??= Promise.all([
    asset('collabrains-logo-wit.png'),
    asset('collabrains-partner-api-icon-512.png'),
  ])
    .then(([logo, robot]) => ({ logo, robot }))
    .catch(() => null));
}

/** Transactional messages to the account owner, never added to a customer's own PDFs or letters. */
export async function customerMail(kind: 'paid' | 'sent', order: Receipt, origin: string) {
  const de = order.locale === 'de';
  const t = (nl: string, german: string) => (de ? german : nl);
  const sent = kind === 'sent';
  const carrier = postCarrier(order.country);
  const title = sent
    ? t('Je brief is verstuurd', 'Dein Brief wurde versendet')
    : t('Betaling ontvangen', 'Zahlung erhalten');
  const intro = sent
    ? t(`We hebben je brief overgedragen aan ${carrier}.`, `Wir haben deinen Brief an ${carrier} übergeben.`)
    : t(
        `Bedankt voor je betaling van ${euros(order.amount ?? 0)}. Je brief staat in de wachtrij om geprint te worden.`,
        `Danke für deine Zahlung von ${euros(order.amount ?? 0, true)}. Dein Brief ist jetzt in der Druckwarteschlange.`,
      );
  const code = sent && order.tracking ? `${t('Track & trace', 'Sendungsnummer')}: ${order.tracking}` : '';
  const hint = !sent
    ? t(
        'Je krijgt bericht zodra we je brief aan de postbezorger hebben meegegeven.',
        'Du bekommst eine Nachricht, sobald wir deinen Brief dem Versanddienst übergeben haben.',
      )
    : code
      ? t(
          'Met je verzendcode kun je bij de vervoerder zien waar je brief is.',
          'Mit deiner Sendungsnummer kannst du deinen Brief beim Versanddienst verfolgen.',
        )
      : t(
          'De overdracht is bevestigd. Bij standaardpost is er geen bezorgbevestiging.',
          'Die Übergabe ist bestätigt. Für Standardpost gibt es keine Zustellbestätigung.',
        );
  const url = `${new URL(origin).origin}/bestellingen/${encodeURIComponent(order.id)}`;
  const action = t('Bekijk je bestelling', 'Bestellung ansehen');
  const feedback = t(
    'Hoe ging het versturen? Geef je beoordeling',
    'Wie war der Versand? Gib eine Bewertung ab',
  );
  const support = t('Hulp nodig?', 'Brauchst du Hilfe?');
  const contact = businessContact();
  const channels = [
    { name: 'CollaBrains Support', href: supportSite },
    { name: t('Bellen', 'Anrufen'), href: contact.phone },
    { name: 'WhatsApp', href: contact.whatsapp },
  ].filter((link): link is { name: string; href: string } => !!link.href);
  const art = await inlineBrand();
  const subject = `CollaBrains Office · ${title} · ${order.number}`.replace(/[\r\n]/g, ' ');
  const text = [
    subject,
    intro,
    code,
    `${action}: ${url}`,
    `Braini: ${hint}`,
    sent ? `${feedback}: ${url}#beoordeling` : null,
    support,
    ...channels.map((c) => `${c.name}: ${c.href}`),
  ]
    .filter(Boolean)
    .join('\n\n');
  const html = `<!doctype html><html lang="${de ? 'de' : 'nl'}"><body style="margin:0;background:#f4f3fa;color:#151329;font:16px/1.6 Arial,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 8px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:570px;background:white;border-radius:18px;text-align:left;overflow:hidden;border:1px solid #e6e0f4">
    <tr><td style="background:#101331;color:#fff;padding:18px 28px;font-size:20px;font-weight:bold">${art ? '<img src="cid:office-logo" alt="CollaBrains" width="113" style="vertical-align:middle;margin-right:12px">' : 'CollaBrains '}<span style="color:#c8b4ff">Office</span></td></tr>
    <tr><td style="padding:30px 28px 24px"><div style="font-size:13px;color:#625777">${t('Bestelling', 'Bestellung')} ${escape(order.number)}</div>
    <h1 style="font-size:25px;line-height:1.25;margin:10px 0 18px">${title}</h1><p>${escape(intro)}</p>
    ${code ? `<p style="font-weight:bold">${escape(code)}</p>` : ''}
    <a href="${escape(url)}" style="display:inline-block;background:#6b3cde;color:white;text-decoration:none;border-radius:24px;font-weight:bold;padding:11px 21px;margin:6px 0 26px">${action} →</a>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f2ff;border-radius:14px"><tr>
    ${art ? '<td width="66" style="padding-left:12px"><img src="cid:office-braini" alt="" width="64" height="64" style="display:block;border-radius:50%"></td>' : ''}
    <td style="font-size:14px;line-height:1.6;padding:16px"><b style="color:#5831b5">Braini · ${t('Je Office-assistent', 'Dein Office-Assistent')}</b><br>${hint}</td></tr></table>
    ${sent ? `<p style="margin:20px 0 0;font-size:14px"><a style="color:#5831b5" href="${escape(url)}#beoordeling">${feedback} →</a></p>` : ''}
    <p style="font-size:13px;margin:22px 0 0">${support} ${channels.map((c) => `<a style="color:#5831b5" href="${escape(c.href)}">${c.name}</a>`).join(' · ')}</p></td></tr></table></td></tr></table></body></html>`;
  return {
    subject,
    text,
    html,
    attachments: art
      ? [
          { filename: 'CollaBrains.png', cid: 'office-logo', content: art.logo, contentType: 'image/png' },
          { filename: 'Braini.png', cid: 'office-braini', content: art.robot, contentType: 'image/png' },
        ]
      : [],
  };
}
