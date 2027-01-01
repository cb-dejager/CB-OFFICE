import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { euros, postCarrier } from './post';
import { businessContact, supportSite } from './office-contact';
import { mailReplyTo } from './mailer';

type Receipt = {
  id: string;
  number: string;
  country: string;
  locale: 'nl' | 'de';
  amount: number | null;
  tracking: string | null;
  name?: string | null;
};

// Dezelfde kleuren en verhoudingen als de site: nachtblauw, violet, lavendel.
const brand = {
  night: '#101331',
  ink: '#151329',
  mute: '#625777',
  violet: '#6b3cde',
  violetSoft: '#5831b5',
  lavender: '#f5f2ff',
  line: '#e6e0f4',
  page: '#f4f3fa',
};

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Alleen de voornaam, zonder aannames over hoe iemand heet. */
function firstName(value?: string | null) {
  const name = (value || '').replace(/\s+/g, ' ').trim();
  if (!name) return '';
  return name.split(' ')[0].slice(0, 40);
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

/**
 * De twee mails die een klant na een bestelling krijgt. Ze komen van Braini —
 * dezelfde stem als in de app — en zien eruit als de site: nachtblauwe kop,
 * violette knop, lavendel blok. Alles staat in tabellen met inline stijlen,
 * want dat is wat Outlook en Gmail heel laten.
 */
export async function customerMail(kind: 'paid' | 'sent', order: Receipt, origin: string) {
  const de = order.locale === 'de';
  const t = (nl: string, german: string) => (de ? german : nl);
  const sent = kind === 'sent';
  const carrier = postCarrier(order.country);
  const greeting = firstName(order.name);
  const title = sent
    ? t('Je brief is op de post', 'Dein Brief ist unterwegs')
    : t('Betaling gelukt — ik ga je brief drukken', 'Zahlung erhalten — ich drucke deinen Brief');
  const intro = sent
    ? t(
        `Ik heb je brief aan ${carrier} meegegeven. Vanaf hier is het aan hen.`,
        `Ich habe deinen Brief an ${carrier} übergeben. Ab hier sind sie zuständig.`,
      )
    : t(
        `Dank je, je betaling van ${euros(order.amount ?? 0)} is binnen. Ik zet je brief nu in de drukrij.`,
        `Danke, deine Zahlung über ${euros(order.amount ?? 0, true)} ist da. Ich lege deinen Brief in die Druckreihe.`,
      );
  const code = sent && order.tracking ? `${t('Volgcode', 'Sendungsnummer')}: ${order.tracking}` : '';
  const hint = !sent
    ? t(
        'Zodra de printkamer je brief heeft afgegeven, stuur ik je weer een bericht. Je hoeft niets te doen.',
        'Sobald der Druckraum deinen Brief übergeben hat, melde ich mich wieder. Du musst nichts tun.',
      )
    : code
      ? t(
          'Met de code hierboven zie je bij de vervoerder waar je brief is. Standaardpost heeft geen bezorgbevestiging — dat is normaal.',
          'Mit der Nummer oben siehst du beim Versanddienst, wo dein Brief ist. Standardpost hat keine Zustellbestätigung — das ist normal.',
        )
      : t(
          'De overdracht is gelukt. Bij gewone brievenbuspost hoort daar geen bezorgbewijs bij; bij aangetekend krijg je een code.',
          'Die Übergabe ist erledigt. Bei normaler Briefpost gibt es dafür keinen Zustellnachweis; bei Einschreiben bekommst du eine Nummer.',
        );
  const url = `${new URL(origin).origin}/bestellingen/${encodeURIComponent(order.id)}`;
  const action = t('Bekijk je bestelling', 'Bestellung ansehen');
  const feedback = t('Hoe ging het? Geef je beoordeling', 'Wie war es? Gib eine Bewertung ab');
  const support = t('Vragen?', 'Fragen?');
  const contact = businessContact();
  const channels = [
    { name: 'CollaBrains Support', href: supportSite },
    { name: t('Bellen', 'Anrufen'), href: contact.phone },
    { name: 'WhatsApp', href: contact.whatsapp },
  ].filter((link): link is { name: string; href: string } => !!link.href);
  const art = await inlineBrand();
  const subject = sent
    ? t(`Je brief is op de post · ${order.number}`, `Dein Brief ist unterwegs · ${order.number}`)
    : t(`Betaling gelukt · ${order.number}`, `Zahlung erhalten · ${order.number}`);
  const replyNote = t(
    `Antwoorden op deze mail komen bij ${mailReplyTo()} — ik lees mee.`,
    `Antworten auf diese Mail landen bei ${mailReplyTo()} — ich lese mit.`,
  );
  const rows = [
    [t('Bestelling', 'Bestellung'), order.number],
    [t('Vervoerder', 'Versanddienst'), carrier],
    [t('Bedrag', 'Betrag'), euros(order.amount ?? 0, de)],
  ];
  const text = [
    subject,
    greeting ? `${t('Hoi', 'Hallo')} ${greeting},` : '',
    intro,
    ...rows.map(([label, value]) => `${label}: ${value}`),
    code,
    `${action}: ${url}`,
    `Braini: ${hint}`,
    sent ? `${feedback}: ${url}#beoordeling` : '',
    support,
    ...channels.map((c) => `${c.name}: ${c.href}`),
    replyNote,
    `${t('Privacy & voorwaarden', 'Datenschutz & AGB')}: ${new URL(origin).origin}/juridisch`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const html = `<!doctype html><html lang="${de ? 'de' : 'nl'}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:${brand.page};color:${brand.ink};font:16px/1.6 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${brand.page}">
<tr><td align="center" style="padding:26px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background:#ffffff;border:1px solid ${brand.line};border-radius:20px;overflow:hidden">
  <tr><td style="background:${brand.night};padding:18px 26px">
    <span style="font-size:19px;font-weight:800;color:#ffffff;letter-spacing:-0.2px">${
      art ? `<img src="cid:office-logo" alt="CollaBrains" width="104" style="vertical-align:middle;margin-right:10px;border:0">` : 'CollaBrains '
    }<span style="color:#c8b4ff">Office</span></span>
  </td></tr>
  <tr><td style="padding:30px 26px 8px">
    <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${brand.mute}">${t('Bestelling', 'Bestellung')} ${escape(order.number)}</div>
    <h1 style="margin:10px 0 16px;font-size:25px;line-height:1.25;font-weight:800;color:${brand.ink}">${escape(title)}</h1>
    <p style="margin:0 0 14px">${greeting ? `${t('Hoi', 'Hallo')} ${escape(greeting)},<br>` : ''}${escape(intro)}</p>
    ${code ? `<p style="margin:0 0 14px;font-weight:700">${escape(code)}</p>` : ''}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:6px 0 20px;border-collapse:separate">
      ${rows
        .map(
          ([label, value]) =>
            `<tr><td style="padding:7px 0;border-bottom:1px solid ${brand.line};color:${brand.mute};font-size:14px">${escape(label)}</td><td style="padding:7px 0;border-bottom:1px solid ${brand.line};text-align:right;font-weight:700;font-size:14px">${escape(value)}</td></tr>`,
        )
        .join('')}
    </table>
    <a href="${escape(url)}" style="display:inline-block;background:${brand.violet};color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px;padding:12px 22px">${escape(action)} →</a>
  </td></tr>
  <tr><td style="padding:20px 26px 4px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${brand.lavender};border-radius:16px">
      <tr>
        ${art ? `<td width="70" valign="top" style="padding:14px 0 14px 14px"><img src="cid:office-braini" alt="Braini" width="56" height="56" style="display:block;border-radius:50%;border:0"></td>` : ''}
        <td style="padding:14px 16px;font-size:14px;line-height:1.6">
          <b style="color:${brand.violetSoft}">Braini · ${t('je Office-assistent', 'dein Office-Assistent')}</b>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0"><tr>
            <td width="18" height="3" style="background:${brand.violet};border-radius:2px;font-size:0;line-height:0">&nbsp;</td>
            <td width="5" style="font-size:0;line-height:0">&nbsp;</td>
            <td width="18" height="3" style="background:#b394ff;border-radius:2px;font-size:0;line-height:0">&nbsp;</td>
          </tr></table>
          <div style="margin-top:8px">${escape(hint)}</div>
        </td>
      </tr>
    </table>
    ${sent ? `<p style="margin:16px 0 0;font-size:14px"><a href="${escape(url)}#beoordeling" style="color:${brand.violetSoft};font-weight:700">${escape(feedback)} →</a></p>` : ''}
  </td></tr>
  <tr><td style="padding:16px 26px 26px">
    <p style="margin:0 0 10px;font-size:14px;color:${brand.mute}">${escape(support)} ${channels
      .map(
        (c) =>
          `<a href="${escape(c.href)}" style="color:${brand.violetSoft};text-decoration:underline">${escape(c.name)}</a>`,
      )
      .join(' · ')}</p>
    <p style="margin:0 0 10px;font-size:12px;color:${brand.mute}">${escape(replyNote)}</p>
    <p style="margin:0;font-size:12px;color:${brand.mute};border-top:1px solid ${brand.line};padding-top:12px">
      CollaBrains Office · <a href="${escape(new URL(origin).origin)}" style="color:${brand.violetSoft}">${escape(new URL(origin).host)}</a> ·
      <a href="${escape(new URL(origin).origin)}/juridisch" style="color:${brand.violetSoft}">${t('Privacy &amp; voorwaarden', 'Datenschutz &amp; AGB')}</a> ·
      <a href="${escape(new URL(origin).origin)}/juridisch#colofon" style="color:${brand.violetSoft}">${t('Colofon', 'Impressum')}</a>
    </p>
  </td></tr>
</table>
</td></tr></table></body></html>`;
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
