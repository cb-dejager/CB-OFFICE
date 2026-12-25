import { brandEmailHtml } from "@/lib/email-brand";

export type CommunicationEmailKind = "welcome" | "shipment_sent" | "shipment_status" | "marketing_confirmation" | "tips" | "campaign";
export type EmailLocale = "nl" | "de";
export type MarketingTopic = "tips" | "campaign";

export type CommunicationEmailMessage = {
  subject: string;
  text: string;
  html: string;
};

/** Reject placeholder/demo addresses and malformed values before they reach SMTP. */
export function isDeliverableEmail(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const email = value.trim().toLowerCase();
  return email.length <= 255 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    email !== "demo@postai.app" &&
    !email.endsWith(".invalid");
}

function cleanText(value: string | null | undefined): string {
  return (value ?? "").replace(/[\r\n\p{Cc}]+/gu, " ").trim();
}

function firstName(value: string | null | undefined): string {
  return cleanText(value).split(/\s+/).filter(Boolean)[0] ?? "";
}

export function buildPublicAppLink(path: string): string | null {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) return null;
  try {
    const base = new URL(configured);
    if ((base.protocol !== "https:" && base.protocol !== "http:") || base.username || base.password) return null;
    return new URL(path, base).toString();
  } catch {
    return null;
  }
}

export function buildWelcomeEmail(input: {
  locale: EmailLocale;
  name?: string | null;
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const name = firstName(input.name);
  const title = locale === "de" ? "Willkommen bei PostAI" : "Welkom bij PostAI";
  const greeting = locale === "de"
    ? name ? `Guten Tag ${name},` : "Guten Tag,"
    : name ? `Hoi ${name},` : "Hoi,";
  const paragraphs = locale === "de"
    ? [
        greeting,
        "Ihr Konto ist bereit. Unter „Meine Post“ finden Sie Ihre Entwürfe und Bestellungen; in Ihrem Konto verwalten Sie persönliche Angaben und E-Mail-Einstellungen.",
        "Sie behalten die Kontrolle: Prüfen und bestätigen Sie jede Bestellung selbst, bevor sie versendet wird.",
      ]
    : [
        greeting,
        "Je account is klaar. Bij Mijn Post vind je je concepten en bestellingen; in je account beheer je je gegevens en e-mailvoorkeuren.",
        "Jij houdt de regie: je controleert en bevestigt elke bestelling zelf voordat die wordt verzonden.",
      ];
  const action = locale === "de" ? "PostAI öffnen" : "Naar PostAI";
  const actionUrl = buildPublicAppLink("/start");
  const note = locale === "de"
    ? "Einmalige Service-E-Mail zu Ihrem neuen Konto. Dies ist kein Newsletter."
    : "Eenmalig servicebericht over je nieuwe account. Dit is geen nieuwsbrief.";
  const text = [title, ...paragraphs, actionUrl ? `${action}: ${actionUrl}` : "", note].filter(Boolean).join("\n\n");

  return {
    subject: `PostAI — ${title}`,
    text,
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: actionUrl ? { label: action, href: actionUrl } : undefined,
    }),
  };
}

export function buildShipmentStatusUpdateEmail(input: {
  locale: EmailLocale;
  orderId: string;
  trackingCode?: string | null;
  statusLabel?: string | null;
  orderTitle?: string | null;
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const reference = cleanText(input.orderId).slice(0, 8).toUpperCase();
  const trackingCode = cleanText(input.trackingCode);
  const status = cleanText(input.statusLabel) || (locale === "de" ? "Status aktualisiert" : "Status bijgewerkt");
  const orderTitle = cleanText(input.orderTitle);
  const title = locale === "de"
    ? "Neuer Sendungsstatus für Ihre Briefbestellung"
    : "Nieuwe verzendstatus voor je briefbestelling";
  const paragraphs = (locale === "de"
    ? [
        `Der Versandstatus Ihrer Bestellung mit der Referenz #${reference} hat sich geändert: ${status}.`,
        orderTitle ? `Brief: ${orderTitle}.` : "",
        trackingCode ? `Sendungsnummer: ${trackingCode}.` : "",
        "Sie können Ihre E-Mail-Einstellung für Versandupdates jederzeit in Ihrem Konto ändern.",
      ]
    : [
        `De verzendstatus van je bestelling met referentie #${reference} is bijgewerkt: ${status}.`,
        orderTitle ? `Brief: ${orderTitle}.` : "",
        trackingCode ? `Track & trace-code: ${trackingCode}.` : "",
        "Je kunt e-mailupdates over verzending op elk moment aanpassen in je account.",
      ]).filter(Boolean);
  const action = locale === "de" ? "E-Mail-Einstellungen öffnen" : "E-mailvoorkeuren beheren";
  const actionUrl = buildPublicAppLink("/profiel");
  const note = locale === "de"
    ? "Service-E-Mail zu einer von Ihnen aufgegebenen Bestellung."
    : "Servicebericht over een door jou geplaatste bestelling.";
  const text = [title, ...paragraphs, actionUrl ? `${action}: ${actionUrl}` : "", note].filter(Boolean).join("\n\n");

  return {
    subject: `PostAI — ${title}`,
    text,
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: actionUrl ? { label: action, href: actionUrl } : undefined,
    }),
  };
}

export function buildShipmentStatusEmail(input: {
  locale: EmailLocale;
  orderId: string;
  trackingCode?: string | null;
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const reference = cleanText(input.orderId).slice(0, 8).toUpperCase();
  const trackingCode = cleanText(input.trackingCode);
  const title = locale === "de" ? "Ihre Briefbestellung wurde versendet" : "Je briefbestelling is verzonden";
  const paragraphs = locale === "de"
    ? [
        `Ihre Bestellung mit der Referenz #${reference} wurde von uns als versendet markiert.`,
        trackingCode
          ? `Sendungsnummer: ${trackingCode}. Den aktuellen Status erfahren Sie beim Versanddienstleister.`
          : "Für diese Sendung ist keine Sendungsnummer verfügbar.",
        "Sie können Ihre E-Mail-Einstellung für Versandupdates jederzeit in Ihrem Konto ändern.",
      ]
    : [
        `We hebben je bestelling met referentie #${reference} als verzonden gemarkeerd.`,
        trackingCode
          ? `Track & trace-code: ${trackingCode}. De actuele status vind je bij de vervoerder.`
          : "Voor deze verzending is geen track & trace-code beschikbaar.",
        "Je kunt e-mailupdates over verzending op elk moment aanpassen in je account.",
      ];
  const action = locale === "de" ? "E-Mail-Einstellungen öffnen" : "E-mailvoorkeuren beheren";
  const actionUrl = buildPublicAppLink("/profiel");
  const note = locale === "de"
    ? "Service-E-Mail zu einer von Ihnen aufgegebenen Bestellung."
    : "Servicebericht over een door jou geplaatste bestelling.";
  const text = [title, ...paragraphs, actionUrl ? `${action}: ${actionUrl}` : "", note].filter(Boolean).join("\n\n");

  return {
    subject: `PostAI — ${title}`,
    text,
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: actionUrl ? { label: action, href: actionUrl } : undefined,
      includeLegalFooter: true,
    }),
  };
}

export function buildMarketingConfirmationEmail(input: {
  locale: EmailLocale;
  confirmationUrl: string;
  topics: MarketingTopic[];
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const title = locale === "de" ? "Bitte bestätigen Sie Ihre E-Mail-Auswahl" : "Bevestig je e-mailkeuze";
  const topicLabels = locale === "de"
    ? [
        input.topics.includes("tips") ? "praktische Tipps" : "",
        input.topics.includes("campaign") ? "Produktneuigkeiten und Angebote" : "",
      ].filter(Boolean)
    : [
        input.topics.includes("tips") ? "praktische tips" : "",
        input.topics.includes("campaign") ? "productnieuws en aanbiedingen" : "",
      ].filter(Boolean);
  const paragraphs = locale === "de"
    ? [
        "Sie haben sich für E-Mails von PostAI eingetragen. Bitte bestätigen Sie Ihre Auswahl, damit wir die gewünschten Nachrichten senden dürfen.",
        `Ausgewählt: ${topicLabels.join(" und ")}.`,
        "Ohne Bestätigung erhalten Sie keine Marketing-E-Mails. Wenn Sie sich nicht eingetragen haben, können Sie diese Nachricht ignorieren.",
      ]
    : [
        "Je hebt je aangemeld voor e-mails van PostAI. Bevestig je keuze, dan sturen we alleen de berichten waarvoor je toestemming hebt gegeven.",
        `Je koos voor: ${topicLabels.join(" en ")}.`,
        "Zonder bevestiging ontvang je geen marketingmails. Heb je je niet aangemeld? Dan kun je dit bericht negeren.",
      ];
  const action = locale === "de" ? "Auswahl bestätigen" : "Mijn keuze bevestigen";
  const note = locale === "de"
    ? "Die Anmeldung wird erst nach Ihrer Bestätigung aktiviert."
    : "Je aanmelding wordt pas na jouw bevestiging actief.";
  return {
    subject: `PostAI — ${title}`,
    text: [title, ...paragraphs, `${action}: ${input.confirmationUrl}`, note].join("\n\n"),
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: { label: action, href: input.confirmationUrl },
    }),
  };
}

export function buildTipsEmail(input: {
  locale: EmailLocale;
  unsubscribeUrl: string;
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const title = locale === "de" ? "Drei kleine Tipps für Ihren nächsten Brief" : "Drie kleine tips voor je volgende brief";
  const paragraphs = locale === "de"
    ? [
        "Beginnen Sie mit Ihrem Ziel und legen Sie wichtige Referenznummern sowie benötigte Anlagen bereit.",
        "Prüfen Sie Namen, Beträge und Fristen besonders sorgfältig. Halten Sie jeden Absatz bei einem Thema.",
        "Sehen Sie sich vor dem Versand die Vorschau und beide Adressen an. Die Bestellung wird erst nach Ihrer eigenen Bestätigung ausgelöst.",
      ]
    : [
        "Begin met je doel en leg belangrijke referentienummers en eventuele bijlagen alvast klaar.",
        "Controleer namen, bedragen en termijnen extra goed. Houd elke alinea bij één onderwerp.",
        "Bekijk vóór verzending de preview en beide adressen. De bestelling wordt pas na jouw eigen bevestiging gestart.",
      ];
  const action = locale === "de" ? "Brief vorbereiten" : "Begin een brief";
  const actionUrl = buildPublicAppLink("/start");
  const unsubscribeLabel = locale === "de" ? "Keine Tipps mehr erhalten" : "Geen tips meer ontvangen";
  const note = locale === "de" ? "Praktische Tipps von PostAI." : "Praktische tips van PostAI.";
  const text = [title, ...paragraphs, actionUrl ? `${action}: ${actionUrl}` : "", `${unsubscribeLabel}: ${input.unsubscribeUrl}`, note].filter(Boolean).join("\n\n");
  return {
    subject: `PostAI — ${title}`,
    text,
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: actionUrl ? { label: action, href: actionUrl } : undefined,
      unsubscribe: { label: unsubscribeLabel, href: input.unsubscribeUrl },
    }),
  };
}

export function buildCampaignEmail(input: {
  locale: EmailLocale;
  title: string;
  paragraphs: string[];
  unsubscribeUrl: string;
}): CommunicationEmailMessage {
  const locale = input.locale === "de" ? "de" : "nl";
  const title = cleanText(input.title);
  const paragraphs = input.paragraphs.map((paragraph) => cleanText(paragraph)).filter(Boolean);
  const action = locale === "de" ? "PostAI öffnen" : "Naar PostAI";
  const actionUrl = buildPublicAppLink("/start");
  const unsubscribeLabel = locale === "de" ? "Marketing-E-Mails abbestellen" : "Afmelden voor marketingmails";
  const note = locale === "de" ? "Sie erhalten diese Nachricht aufgrund Ihrer E-Mail-Auswahl." : "Je ontvangt dit bericht op basis van je e-mailkeuze.";
  const text = [title, ...paragraphs, actionUrl ? `${action}: ${actionUrl}` : "", `${unsubscribeLabel}: ${input.unsubscribeUrl}`, note].filter(Boolean).join("\n\n");
  return {
    subject: `PostAI — ${title}`,
    text,
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale,
      action: actionUrl ? { label: action, href: actionUrl } : undefined,
      unsubscribe: { label: unsubscribeLabel, href: input.unsubscribeUrl },
    }),
  };
}
