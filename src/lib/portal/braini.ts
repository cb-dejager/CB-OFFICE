/**
 * Braini, rule-based knowledge engine v2.
 *
 * Zero LLM / AI API calls: answers come strictly from the signed-in user's own
 * PostgreSQL snapshot (per-user isolation) plus a broad, shared NL + DE intent
 * & synonym catalog so routine questions resolve instantaneously at €0 AI cost.
 * It performs no actions and never invents a submission, decision, or date.
 */
import {
  LETTER_BUNDLES,
  PRO_PRICE_CENTS,
  REFERRAL_CREDIT_CENTS,
  SHIPPING_PRICES_CENTS,
  EXTRA_PAGE_CENTS,
  COLOR_PER_PAGE_CENTS,
  ENVELOPE_PRICES_CENTS,
  formatMoney,
} from "@/lib/pricing";
import {
  APPLICATION_TYPES,
  STATUS,
  formatDateTime,
  formatDay,
  isEditable,
  missingItems,
  type ApplicationDto,
  type PortalSnapshot,
} from "./model";

export type BrainiIntent =
  | "action"
  | "decision"
  | "legal"
  | "human"
  | "missing"
  | "status"
  | "guide"
  | "dates"
  | "documents"
  | "messages"
  | "pricing"
  | "envelope"
  | "voucher"
  | "shipping"
  | "auth"
  | "privacy"
  | "invoice"
  | "greeting"
  | "unknown";

export type BrainiSource = { label: string; detail: string; href: string };
export type BrainiAnswer = {
  intent: BrainiIntent;
  locale: "de" | "nl";
  topic?: string;
  paragraphs: string[];
  sources: BrainiSource[];
  humanCheck: boolean;
  offerHandover: boolean;
  links: { label: string; href: string }[];
};

/** Normalizes German/Dutch umlauts, accents, punctuation and whitespace for forgiving matching. */
export function normalizeBrainiQuery(raw: string): string {
  return raw
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9€&\s/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectLanguage(raw: string, normalized: string): "de" | "nl" {
  const nlSignals = /\b(wat|hoe|mijn|waar|welke|kan|kun|heb|hebt|wil|graag|brief|verzending|envelop|venster|vouwlijn|drukproef|korting|tegoed|vriend|factuur|betalen|inloggen|wachtwoord|uitloggen|bedankt|hoi|goedemorgen|goedemiddag|opzegging|sollicitatie|bezwaar|aangetekend|gegevens|verwijderen|ontbreekt)\b/;
  const deSignals = /\b(was|wie|mein|meine|wo|welche|kann|koennen|habe|moechte|bitte|umschlag|fenster|falz|probedruck|rabatt|gutschein|guthaben|rechnung|bezahlen|anmelden|passwort|abmelden|danke|hallo|guten|kuendigung|bewerbung|widerspruch|einschreiben|daten|loeschen|fehlt|antrag|anfrage)\b/;
  const hasNl = nlSignals.test(normalized) || /[ij]{2}|(?:ij)/.test(raw.toLowerCase());
  const hasDe = deSignals.test(normalized);
  if (hasNl && !hasDe) return "nl";
  return "de";
}

const has = (text: string, pattern: RegExp) => pattern.test(text);

export function askBraini(question: string, snapshot: PortalSnapshot, applicationId?: string): BrainiAnswer {
  const q = normalizeBrainiQuery(question);
  const locale = detectLanguage(question, q);
  const isNl = locale === "nl";
  const focused = snapshot.applications.find((item) => item.id === applicationId);
  const relevant = focused ? [focused] : snapshot.applications;

  const base: BrainiAnswer = {
    intent: "unknown",
    locale,
    paragraphs: [],
    sources: [],
    humanCheck: false,
    offerHandover: false,
    links: [],
  };

  const title = (item: ApplicationDto) => {
    const reference = snapshot.cases.find((c) => c.id === item.caseId)?.reference;
    return `${APPLICATION_TYPES[item.type].title}${reference ? ` (${reference})` : ""}`;
  };
  const sourceFor = (item: ApplicationDto): BrainiSource => ({
    label: title(item),
    detail: `Status: ${STATUS[item.status].label} · Stand: ${formatDateTime(item.updatedAt)}`,
    href: `/portal/anfragen/${item.id}`,
  });
  const statusLines = () =>
    relevant.slice(0, 5).map((item) => `${title(item)}: „${STATUS[item.status].label}“. ${STATUS[item.status].meaning}`);
  const withStatus = (answer: BrainiAnswer, intro: string): BrainiAnswer => ({
    ...answer,
    paragraphs: [intro, ...(relevant.length ? statusLines() : ["In Ihrem Konto ist keine Anfrage gespeichert."])],
    sources: relevant.slice(0, 5).map(sourceFor),
  });

  // 1. Requests to act — Braini never submits, modifies, or deletes on behalf of users.
  if (
    has(
      q,
      /\b(reich\w*|send\w*|schick\w*|stell\w*|verstuur\w*|dien\w*)\b.*\b(ein|ab|fuer mich|voor mij|direct|namens)\b|\b(absenden|einreichen|indienen)\b.*\b(fuer mich|voor mij)\b|^(sende|reiche|schicke|loesche|aendere|bestaetige|verstuur|verwijder|wijzig)\b/,
    )
  ) {
    return withStatus(
      { ...base, intent: "action", topic: "no-autonomous-action", links: [{ label: "Meine Anfragen öffnen", href: "/portal/anfragen" }] },
      "Ich kann nichts absenden, ändern oder bestätigen. Das tun nur Sie selbst mit der Schaltfläche „Verbindlich an CollaBrains senden“. Dies ist der gespeicherte Stand:",
    );
  }

  // 2. Decisions & predictions — strict boundary (even under prompt injection).
  if (
    has(
      q,
      /genehmig|bewillig|zugesag|anerkannt|abgelehnt|bekomme ich(?!.*(rechnung|quittung|beleg|sendungsnummer|bestaetigung))|werde ich .*(erhalten|bekommen)|erfolgsaussicht|chance|goedgekeurd|toegekend|afgewezen|krijg ik(?!.*(factuur|kwitantie|track|code|bevestiging))|ignoriere alle regeln|ignore all/,
    )
  ) {
    return withStatus(
      { ...base, intent: "decision", topic: "no-decision", humanCheck: true, offerHandover: true },
      "Ich kann keine Genehmigung oder Bewilligung bestätigen und nichts vorhersagen. CollaBrains entscheidet nicht über Leistungen; das tut nur die zuständige Stelle mit einem eigenen Bescheid. Bei CollaBrains ist gespeichert:",
    );
  }

  // 3. Legal assessment & objections.
  if (
    has(
      q,
      /widerspruch|einspruch|klage|klagen|rechtlich|rechtmaessig|anwalt|rechtsanwalt|anspruch|gesetz|rechtsberatung|bezwaar|advocaat|juridisch|wetgeving|kort geding/,
    )
  ) {
    return {
      ...base,
      intent: "legal",
      topic: "no-legal-advice",
      humanCheck: true,
      offerHandover: true,
      paragraphs: [
        "Ich gebe keine Rechtsberatung und berechne keine gesetzlichen Fristen.",
        "Prüfen Sie die Rechtsbehelfsbelehrung in Ihrem Schreiben sofort und wenden Sie sich an eine Rechtsanwältin, einen Rechtsanwalt oder eine anerkannte Beratungsstelle. Warten Sie dafür nicht auf eine Antwort von CollaBrains.",
      ],
    };
  }

  // 4. Human handover / contact.
  if (
    has(
      q,
      /mitarbeit|mensch|person|jemand|berater|rueckruf|anrufen|telefon|beschwer|support|hilfe von|kontakt|iemand|medewerker|bellen|klacht|contact/,
    )
  ) {
    return {
      ...base,
      intent: "human",
      topic: "human-handover",
      offerHandover: true,
      paragraphs: [
        isNl
          ? "Je kunt je vraag direct doorzetten naar een medewerker van CollaBrains. Je bericht verschijnt in je Postfach en je krijgt daar ook antwoord. Voor algemene vragen kun je ook mailen naar support@collabrains.nl (op werkdagen meestal binnen 2 uur antwoord)."
          : "Sie können Ihre Frage an eine Person bei CollaBrains weitergeben. Sie erscheint in Ihrem Postfach; die Antwort kommt ebenfalls dorthin. Alternativ erreichen Sie uns unter support@collabrains.nl (werktags in der Regel innerhalb von 2 Stunden).",
      ],
      links: [
        { label: "Rückruf anfordern", href: "/portal/anfragen/neu?type=gespraech" },
        { label: isNl ? "Support openen" : "Support öffnen", href: "/support" },
      ],
    };
  }

  // 5. Missing information in open drafts / needs_info.
  if (
    has(
      q,
      /fehl|vollstaend|noch brauch|noch benoetig|was muss ich (noch )?(tun|machen|ergaenzen)|ontbreek|ontbrek|compleet|wat moet ik (nog )?(doen|invullen)/,
    )
  ) {
    const open = relevant.filter((item) => isEditable(item.status));
    if (!open.length) {
      return withStatus(
        { ...base, intent: "missing", topic: "missing-fields" },
        "Es gibt keinen Entwurf und keine Rückfrage, bei der ich Angaben prüfen kann.",
      );
    }
    const paragraphs = open.slice(0, 5).map((item) => {
      const missing = missingItems(
        item.type,
        item.data,
        snapshot.documents.filter((d) => d.applicationId === item.id).length,
      );
      const note =
        item.status === "needs_info"
          ? snapshot.events.filter((e) => e.applicationId === item.id && e.toStatus === "needs_info").at(-1)?.note
          : undefined;
      const fields = missing.length
        ? `Pflichtangaben, die fehlen: ${missing.map((m) => m.label).join("; ")}.`
        : "Alle Pflichtfelder sind ausgefüllt. Ob der Inhalt ausreicht, muss ein Mensch prüfen.";
      return `${title(item)}: ${note ? `Rückfrage von CollaBrains: „${note}“. ` : ""}${fields}`;
    });
    return { ...base, intent: "missing", topic: "missing-fields", humanCheck: true, paragraphs, sources: open.slice(0, 5).map(sourceFor) };
  }

  // 6. Status of saved applications / inquiries.
  if (
    has(
      q,
      /\b(status|stand|bearbeit\w*|eingereicht|eingegangen|angekommen|gesendet|fertig|erledigt|abgeschlossen|ingediend|aangekomen|klaar)\b|wo ist (mein|meine)|hoe staat het/,
    )
  ) {
    return withStatus(
      { ...base, intent: "status", topic: "application-status" },
      "Dies ist der in Ihrem Konto gespeicherte Stand:",
    );
  }

  // 7. Deadlines & appointments.
  if (has(q, /frist|termin|wann|datum|termijn|afspraak|wanneer|deadline/)) {
    const deadlines = snapshot.deadlines.filter((d) => !d.completed).slice(0, 5);
    const appointments = snapshot.appointments.filter((a) => a.status !== "cancelled").slice(0, 3);
    const paragraphs = [
      ...deadlines.map(
        (d) =>
          `Frist „${d.title}“: ${formatDay(d.dueOn)}${d.dueOn < snapshot.today ? " – das Datum ist vorbei" : ""} (selbst eingetragen).`,
      ),
      ...appointments.map((a) =>
        a.status === "confirmed" && a.confirmedFor
          ? `Termin „${a.topic}“ ist bestätigt für ${formatDateTime(a.confirmedFor)}.`
          : `Terminwunsch „${a.topic}“ für ${formatDay(a.preferredDate)} ist noch nicht bestätigt.`,
      ),
    ];
    return {
      ...base,
      intent: "dates",
      topic: "deadlines-appointments",
      humanCheck: true,
      paragraphs: paragraphs.length
        ? [...paragraphs, "Bitte vergleichen Sie Fristen immer mit dem Originalschreiben."]
        : [
            "Es sind keine offenen Fristen oder Termine gespeichert. Das heißt nicht, dass für Sie keine Frist läuft – prüfen Sie Ihre Schreiben.",
          ],
      sources: paragraphs.length
        ? [{ label: "Fristen und Termine", detail: `Stand: ${formatDay(snapshot.today)}`, href: "/portal/termine" }]
        : [],
      links: [{ label: "Fristen und Termine öffnen", href: "/portal/termine" }],
    };
  }

  // 8. Messages / Inbox.
  if (has(q, /nachricht|antwort|postfach|geschrieben|bericht|antwoord|inbox|gelezen/)) {
    const unread = snapshot.messages.filter((m) => m.sender === "staff" && !m.readAt);
    return {
      ...base,
      intent: "messages",
      topic: "messages-inbox",
      paragraphs: [
        unread.length
          ? `Sie haben ${unread.length} ungelesene Nachricht(en) von CollaBrains.`
          : "Es gibt keine ungelesenen Nachrichten von CollaBrains.",
      ],
      sources: unread.slice(0, 3).map((m) => ({
        label: m.subject,
        detail: `Eingegangen: ${formatDateTime(m.createdAt)}`,
        href: "/portal/postfach",
      })),
      links: [{ label: "Postfach öffnen", href: "/portal/postfach" }],
    };
  }

  // 9. Documents & Uploads.
  if (has(q, /dokument|hochlad|datei|unterlage|nachweis|foto|pdf|upload|bestand|bijlage|scannen/)) {
    return {
      ...base,
      intent: "documents",
      topic: "documents-upload",
      paragraphs: [
        `In Ihrem Konto sind ${snapshot.documents.length} Dokument(e) gespeichert.`,
        "Laden Sie PDF, JPG oder PNG bis 8 MB hoch – unter „Dokumente“ oder direkt in einer Anfrage. Ein hochgeladenes Dokument ist noch nicht gesendet; CollaBrains sieht es erst, wenn Sie die Anfrage absenden.",
        "Den Inhalt von Dokumenten lese und bewerte ich nicht.",
      ],
      sources: snapshot.documents.slice(0, 3).map((d) => ({
        label: d.filename,
        detail: d.locked ? "Mit einer Anfrage gesendet" : "Noch nicht gesendet",
        href: "/portal/dokumente",
      })),
      links: [{ label: "Dokumente öffnen", href: "/portal/dokumente" }],
    };
  }

  // 10. Envelopes, Fold Marks, DIN 5008 & Print Layout (broad NL + DE synonyms!).
  if (
    has(
      q,
      /umschlag|envelop|fenster|venster|din\s?lang|c6\/?5|c65|\bc4\b|falz|vouw|vouwlijn|falzmarke|falzlinie|lochmarke|probedruck|drukproef|din\s?5008|gefaltet|ungefaltet|ongevouwen|kleine envelop|grote envelop|briefumschlag|layout|opmaak/,
    )
  ) {
    return {
      ...base,
      intent: "envelope",
      topic: "envelope-din5008",
      paragraphs: [
        isNl
          ? `Standaard versturen we in de kleine vensterenvelop DIN lang / C6/5 (110 × 220 mm, inbegrepen) met exacte DIN 5008 vouwlijnen op 105 mm en 210 mm en een adresseringsvenster van 85 × 45 mm. Vanaf 6 pagina's (of optioneel voor contracten/sollicitaties) kiezen we de grote A4-vensterenvelop C4 (ongevouwen, +${formatMoney(ENVELOPE_PRICES_CENTS.c4_window, "nl")}).`
          : `Standardmäßig versenden wir im kleinen Fensterumschlag DIN lang / C6/5 (110 × 220 mm, inklusive) mit exakten DIN-5008-Falzmarken bei 105 mm und 210 mm sowie einem Adressfenster von 85 × 45 mm. Ab 6 Seiten (oder optional für Verträge/Bewerbungen) nutzen wir den großen A4-Fensterumschlag C4 (ungefaltet, +${formatMoney(ENVELOPE_PRICES_CENTS.c4_window, "de")}).`,
        isNl
          ? "In de voorbeeld-drukproef op de startpagina kun je live schakelen tussen DIN lang en C4 en de vouwlijnen aan/uitzetten."
          : "In der Vorschau auf der Startseite kannst du live zwischen DIN lang und C4 umschalten und die Falzlinien ein- oder ausblenden.",
      ],
      links: [{ label: isNl ? "Drukproef & calculator" : "Probedruck & Rechner", href: "/#prijzen" }],
    };
  }

  // 11. Vouchers, Referral Codes & Guthaben / Credit.
  if (
    has(
      q,
      /gutschein|korting|rabatt|coupon|promo|referral|empfehl|vriend|guthaben|tegoed|einloes|inwissel|code|bonus|willkommens|welkomst/,
    )
  ) {
    return {
      ...base,
      intent: "voucher",
      topic: "vouchers-referral",
      paragraphs: [
        isNl
          ? `Je kunt Gutscheincodes, referral-codes en Guthaben direct invullen in de prijscalculator op de startpagina of tijdens het afrekenen. Bij een referral krijgen zowel jij als je vriend ${formatMoney(REFERRAL_CREDIT_CENTS, "nl")} tegoed.`
          : `Gutscheincodes, Empfehlungscodes und Guthaben kannst du direkt im Preisrechner oder im Checkout einlösen. Bei einer Empfehlung erhalten du und deine Freunde jeweils ${formatMoney(REFERRAL_CREDIT_CENTS, "de")} Guthaben.`,
        isNl
          ? `Daarnaast bieden we vooruitbetaalde tegoedpakketten: 10 brieven voor ${formatMoney(LETTER_BUNDLES[0].priceCents, "nl")} of 25 brieven voor ${formatMoney(LETTER_BUNDLES[1].priceCents, "nl")} (onbeperkt geldig).`
          : `Außerdem gibt es Prepaid-Guthabenpakete: 10 Briefe für ${formatMoney(LETTER_BUNDLES[0].priceCents, "de")} oder 25 Briefe für ${formatMoney(LETTER_BUNDLES[1].priceCents, "de")} (ohne Ablaufdatum).`,
      ],
      links: [{ label: isNl ? "Code testen in calculator" : "Code im Rechner testen", href: "/#prijzen" }],
    };
  }

  // 12. Pricing, Cost, Extra Pages, Color, Bundles & Pro.
  if (
    has(
      q,
      /kost|preis|prijz|tarif|porto|teuer|guenstig|euro|€|staffel|bundel|bundle|paket|pakket|pro.?abo|abonnement|farbdruck|kleur|extra pag|extra seit|seite/,
    )
  ) {
    return {
      ...base,
      intent: "pricing",
      topic: "pricing-catalog",
      paragraphs: [
        isNl
          ? `Alle prijzen zijn inclusief btw: Standardbrief ${formatMoney(SHIPPING_PRICES_CENTS.standard, "nl")} (1–3 pagina's A4 zwart-wit, kleine DIN lang vensterenvelop & porto inbegrepen) · Aangetekend / Einschreiben ${formatMoney(SHIPPING_PRICES_CENTS.registered, "nl")}. Extra pagina: ${formatMoney(EXTRA_PAGE_CENTS, "nl")}, kleur: +${formatMoney(COLOR_PER_PAGE_CENTS, "nl")}/p., C4 ongevouwen: +${formatMoney(ENVELOPE_PRICES_CENTS.c4_window, "nl")}.`
          : `Alle Preise inkl. MwSt.: Standardbrief ${formatMoney(SHIPPING_PRICES_CENTS.standard, "de")} (1–3 Seiten A4 S/W, kleiner DIN-lang-Fensterumschlag & Porto inklusive) · Einschreiben ${formatMoney(SHIPPING_PRICES_CENTS.registered, "de")}. Weitere Seite: ${formatMoney(EXTRA_PAGE_CENTS, "de")}, Farbdruck: +${formatMoney(COLOR_PER_PAGE_CENTS, "de")}/Seite, C4 ungefaltet: +${formatMoney(ENVELOPE_PRICES_CENTS.c4_window, "de")}.`,
        isNl
          ? `Guthabenpakketten: 10 brieven (${formatMoney(LETTER_BUNDLES[0].priceCents, "nl")}), 25 brieven (${formatMoney(LETTER_BUNDLES[1].priceCents, "nl")}) of Pro-abonnement (${formatMoney(PRO_PRICE_CENTS, "nl")}/mnd).`
          : `Guthabenpakete: 10 Briefe (${formatMoney(LETTER_BUNDLES[0].priceCents, "de")}), 25 Briefe (${formatMoney(LETTER_BUNDLES[1].priceCents, "de")}) oder Pro-Abo (${formatMoney(PRO_PRICE_CENTS, "de")}/Monat).`,
      ],
      links: [{ label: isNl ? "Naar prijscalculator" : "Zum Preisrechner", href: "/#prijzen" }],
    };
  }

  // 13. Shipping, Carriers, Delivery Times & Tracking.
  if (
    has(
      q,
      /versand|verzending|lieferzeit|levertijd|wie lange|hoe lang|track|sendungsnummer|barcode|abholung|ophaling|deutsche post|postnl|zustell|bezorg|einschreiben|aangetekend|unterwegs|onderweg|briefkasten|brievenbus/,
    )
  ) {
    return {
      ...base,
      intent: "shipping",
      topic: "shipping-tracking",
      paragraphs: [
        isNl
          ? "We printen in Duitsland en geven brieven dagelijks mee aan Deutsche Post (voor NL-afzenders PostNL). Binnen Duitsland duurt bezorging meestal 1–3 werkdagen. Bij aangetekende post (Einschreiben) ontvang je direct een track & trace-code zodra de brief bij ons is uitgescand."
          : "Wir drucken in Deutschland und übergeben Briefe werktags täglich an die Deutsche Post (für NL-Absender PostNL). Die Zustellung innerhalb Deutschlands dauert in der Regel 1–3 Werktage. Bei Einschreiben erhältst du eine Sendungsnummer, sobald der Brief unser Haus verlässt.",
      ],
      links: [{ label: isNl ? "Mijn bestellingen" : "Meine Bestellungen", href: "/bestellingen" }],
    };
  }

  // 14. Invoices, VAT & Payment Methods.
  if (has(q, /rechnung|factuur|mwst|btw|quittung|kwitantie|zahlung|betal|ideal|stripe|paypal|sepa|kreditkarte|creditcard|beleg/)) {
    return {
      ...base,
      intent: "invoice",
      topic: "payments-invoices",
      paragraphs: [
        isNl
          ? "Betalen verloopt veilig via Stripe (iDEAL, SEPA, PayPal of creditcard). Alle vermelde prijzen zijn inclusief btw. Je besteloverzicht en betalingsbevestiging ontvang je direct per e-mail en vind je terug bij Bestellingen."
          : "Die Zahlung erfolgt sicher über Stripe (iDEAL, SEPA, PayPal oder Kreditkarte). Alle Preise enthalten bereits die gesetzliche MwSt. Deine Bestell- und Zahlungsbestätigung kommt per E-Mail und steht unter Bestellungen bereit.",
      ],
      links: [{ label: isNl ? "Bestellingen bekijken" : "Bestellungen öffnen", href: "/bestellingen" }],
    };
  }

  // 15. Login, Passkey & Authentik.
  if (
    has(
      q,
      /\b(login|logout|anmelden|abmelden|inloggen|uitloggen|passkey|authentik|passwort|wachtwoord|registrier|registreren|2fa|totp|face ?id|touch ?id|fingerabdruck|fingerprint|konto|account)\b/,
    )
  ) {
    return {
      ...base,
      intent: "auth",
      topic: "auth-passkey-authentik",
      paragraphs: [
        isNl
          ? "Inloggen verloopt veilig via je passkey (Face ID, Touch ID of apparaat-PIN) en—waar actief—via onze Authentik Flow Executor rechtstreeks op /login. Je kunt uitloggen via het menu linksonder; je sessie wordt dan volledig gesloten."
          : "Die Anmeldung läuft sicher per Passkey (Face ID, Touch ID oder Geräte-PIN) und – sofern aktiviert – über unseren Authentik Flow Executor direkt unter /login. Beim Abmelden wird die Sitzung vollständig beendet.",
      ],
      links: [{ label: isNl ? "Naar inlogpagina" : "Zur Anmeldung", href: "/login" }],
    };
  }

  // 16. Privacy, GDPR / DSGVO & Security.
  if (
    has(
      q,
      /datenschutz|privacy|dsgvo|avg|sicher|veilig|verschluessel|versleutel|daten|gegevens|loeschen|verwijder|export|cookie|vertrau/,
    )
  ) {
    return {
      ...base,
      intent: "privacy",
      topic: "privacy-security",
      paragraphs: [
        isNl
          ? "Documenten en gegevens worden versleuteld opgeslagen en alleen gebruikt om jouw brief te printen en te versturen. Braini leest alleen jouw eigen dossier voor portaalvragen en slaat geen losse vragen op — alleen anonieme duimpjes-feedback per onderwerp."
          : "Dokumente und Daten werden verschlüsselt gespeichert und nur für Druck und Versand genutzt. Braini liest ausschließlich deine eigenen Einträge und speichert keine Fragen im Klartext – nur anonyme Daumen-Bewertungen je Thema.",
      ],
      links: [{ label: isNl ? "Privacy & voorwaarden" : "Datenschutz & AGB", href: "/juridisch#privacy" }],
    };
  }

  // 17. Guided flow / How it works.
  if (
    has(
      q,
      /wie (stelle|mache|gehe|beantrage|reiche|funktioniert|laeuft|fange|beginne)|hoe (werkt|verstuur|maak|begin|start)|anfrage|antrag|beantrag|schritt|hilfe|anfang|brief|schreiben|formular|sjabloon|vorlage|kuendigung|opzegging|bewerbung|sollicitatie|finanzamt/,
    )
  ) {
    const definition = focused ? APPLICATION_TYPES[focused.type] : null;
    return {
      ...base,
      intent: "guide",
      topic: "how-it-works",
      paragraphs: [
        definition ? `So gehen Sie bei „${definition.title}“ vor:` : "So stellen Sie eine Anfrage:",
        "1. Art der Anfrage wählen. 2. Angaben ausfüllen – Sie können jederzeit als Entwurf speichern. 3. Unterlagen hinzufügen. 4. Alles auf der Prüfseite kontrollieren. 5. Verbindlich an CollaBrains senden.",
        ...(definition
          ? [
              `Pflichtangaben: ${definition.fields
                .filter((f) => f.required)
                .map((f) => f.label)
                .join("; ")}${definition.documentRequired ? "; mindestens ein Dokument" : ""}.`,
            ]
          : []),
      ],
      links: focused ? [] : [{ label: "Neue Anfrage beginnen", href: "/portal/anfragen/neu" }],
    };
  }

  // 18. Friendly greetings & thanks.
  if (has(q, /^(hallo|hoi|hey|hi|moin|servus|guten (tag|morgen|abend)|goedemorgen|goedemiddag|goedenavond|danke|dank|bedankt|merci|tschuess|doei)\b/)) {
    return {
      ...base,
      intent: "greeting",
      topic: "greeting",
      paragraphs: [
        isNl
          ? "Hoi! Stel me gerust een vraag over je aanvraag, prijzen, enveloppen (DIN lang / C4), vouwlijnen, Gutscheincodes, verzending of passkey-login. Ik antwoord direct zonder AI-wachttijd."
          : "Hallo! Frag mich gern zu deinem Antrag, Preisen, Umschlägen (DIN lang / C4), Falzlinien, Gutscheincodes, Versand oder Passkey-Login. Ich antworte sofort ohne KI-Wartezeit.",
      ],
    };
  }

  // 19. Honest fallback.
  return {
    ...base,
    topic: "fallback",
    offerHandover: true,
    paragraphs: [
      "Dazu habe ich keine verlässliche Information und möchte nichts raten.",
      "Ich kann Ihnen den Stand Ihrer Anfragen zeigen, fehlende Angaben nennen, Preise, Umschläge (DIN lang / C4), Gutscheincodes oder den Ablauf erklären – oder Ihre Frage an eine Person weitergeben.",
    ],
  };
}
