"use client";

import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-shell";
import { COMPANY_LEGAL } from "@/config/company";

export function DatenschutzClient() {
  return (
    <LegalPageShell
      eyebrow="DSGVO / AVG · TTDSG"
      title={{ de: "Datenschutzerklärung", nl: "Privacyverklaring (AVG / DSGVO)", en: "Privacy Policy (GDPR)" }}
      subtitle={{
        de: "Transparente Übersicht über Zwecke, Rechtsgrundlagen (Art. 6 DSGVO), Empfänger und Ihre Rechte.",
        nl: "Transparant overzicht van doeleinden, rechtsgronden (art. 6 AVG), ontvangers en je rechten.",
        en: "Clear overview of purposes, legal bases (Art. 6 GDPR), recipients and your rights.",
      }}
    >
      {(locale) => (
        <div className="space-y-5 text-sm leading-relaxed text-ink-2">
          <section>
            <h2 className="text-base font-semibold text-ink">
              1. {locale === "de" ? "Verantwortlicher" : locale === "nl" ? "Verwerkingsverantwoordelijke" : "Controller"}
            </h2>
            <p className="mt-1">
              {COMPANY_LEGAL.legalName}, {COMPANY_LEGAL.streetAddress}, {COMPANY_LEGAL.postalCity},{" "}
              {COMPANY_LEGAL.country}. E-Mail:{" "}
              <a className="font-semibold text-accent underline" href={`mailto:${COMPANY_LEGAL.privacyEmail}`}>
                {COMPANY_LEGAL.privacyEmail}
              </a>
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">
              2. {locale === "de" ? "Zwecke & Rechtsgrundlagen (Art. 6 DSGVO)" : locale === "nl" ? "Doeleinden & rechtsgronden" : "Purposes & Legal Bases"}
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <strong>{locale === "de" ? "Vertragserfüllung (Art. 6 Abs. 1 lit. b):" : locale === "nl" ? "Uitvoering overeenkomst (art. 6 lid 1 sub b):" : "Contract performance (Art. 6(1)(b)):"}</strong>{" "}
                {locale === "de"
                  ? "Druck, Frankierung, Abholung in Deutschland, Versand über Deutsche Post / DHL sowie Bestell- und Kontoverwaltung."
                  : locale === "nl"
                    ? "Printen, frankeren, ophaling in Duitsland, verzending via Deutsche Post / DHL en order- en accountbeheer."
                    : "Printing, postage, pickup in Germany, dispatch via Deutsche Post / DHL, and order/account management."}
              </li>
              <li>
                <strong>{locale === "de" ? "Rechtliche Pflicht (Art. 6 Abs. 1 lit. c):" : locale === "nl" ? "Wettelijke plicht (art. 6 lid 1 sub c):" : "Legal obligation (Art. 6(1)(c)):"}</strong>{" "}
                {locale === "de"
                  ? "Steuer- und handelsrechtliche Aufbewahrungspflichten für Zahlungs- und Rechnungsdaten."
                  : locale === "nl"
                    ? "Fiscale bewaarplicht voor betaal- en factuurgegevens."
                    : "Statutory tax and commercial retention obligations for payment and invoice records."}
              </li>
              <li>
                <strong>{locale === "de" ? "Einwilligung (Art. 6 Abs. 1 lit. a):" : locale === "nl" ? "Toestemming (art. 6 lid 1 sub a):" : "Consent (Art. 6(1)(a)):"}</strong>{" "}
                {locale === "de"
                  ? "Optionale Analyse-Ereignisse, Newsletter (Double-Opt-In) und optionale Marketing-Kategorien."
                  : locale === "nl"
                    ? "Optionele analytics-events, nieuwsbrief (double opt-in) en marketingcategorieën."
                    : "Optional analytics events, newsletter (double opt-in) and marketing categories."}
              </li>
              <li>
                <strong>{locale === "de" ? "Berechtigtes Interesse (Art. 6 Abs. 1 lit. f):" : locale === "nl" ? "Gerechtvaardigd belang (art. 6 lid 1 sub f):" : "Legitimate interest (Art. 6(1)(f)):"}</strong>{" "}
                {locale === "de"
                  ? "IT-Sicherheit, Missbrauchs- und Spamschutz (Rate-Limiting, Honeypot) sowie technische Fehleranalyse."
                  : locale === "nl"
                    ? "IT-beveiliging, misbruik- en spambescherming (rate-limiting, honeypot) en technische foutanalyse."
                    : "IT security, abuse/spam protection (rate limiting, honeypot) and technical reliability."}
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">
              3. {locale === "de" ? "Empfänger & Auftragsverarbeiter" : locale === "nl" ? "Ontvangers & verwerkers" : "Recipients & Processors"}
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li><strong>Deutsche Post / DHL:</strong> {locale === "de" ? "Empfänger- und Absenderdaten sowie Frankierung für den Inlandsversand in Deutschland." : locale === "nl" ? "Ontvanger- en afzendergegevens en frankering voor binnenlandse verzending in Duitsland." : "Sender/recipient address data and postage for domestic German delivery."}</li>
              <li><strong>Stripe:</strong> {locale === "de" ? "Zahlungsabwicklung (Karte, iDEAL). PostAI speichert keine vollständigen Kartendaten." : locale === "nl" ? "Betalingsverwerking (kaart, iDEAL). PostAI slaat geen volledige kaartgegevens op." : "Payment processing (card, iDEAL). PostAI does not store full card numbers."}</li>
              <li><strong>Hosting & Datenbank:</strong> {locale === "de" ? "Verschlüsselte Speicherung hochgeladener PDF-Entwürfe (AES-256-GCM) und httpOnly-Sitzungen." : locale === "nl" ? "Versleutelde opslag van PDF-concepten (AES-256-GCM) en httpOnly-sessies." : "Encrypted storage of uploaded PDF drafts (AES-256-GCM) and httpOnly sessions."}</li>
              <li><strong>E-Mail (SMTP):</strong> {locale === "de" ? "Versand von Bestellbestätigungen, APK-Hinweisen und Support-Antworten." : locale === "nl" ? "Verzending van orderbevestigingen, APK-herinneringen en supportantwoorden." : "Delivery of order confirmations, APK reminders and support replies."}</li>
              <li><strong>RDW Open Data (opendata.rdw.nl):</strong> {locale === "de" ? "Nur bei aktiver Nutzung des Fahrzeugmoduls wird das eingegebene Kennzeichen zur Abfrage öffentlicher Fahrzeugbasisdaten übermittelt; keine unnötige Protokollierung." : locale === "nl" ? "Alleen bij actief gebruik van de voertuigmodule wordt het ingevoerde kenteken opgevraagd bij RDW Open Data; geen overmatige logging." : "Only when actively using the vehicle module is the entered licence plate queried against RDW Open Data; no excessive logging."}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">
              4. {locale === "de" ? "Speicherdauer" : locale === "nl" ? "Bewaartermijnen" : "Retention Periods"}
            </h2>
            <p className="mt-1">
              {locale === "de"
                ? "Kontodaten und Entwürfe bis zur Löschung durch den Nutzer. Bestell- und Rechnungsdaten gemäß gesetzlichen Fristen (in der Regel 6 bis 10 Jahre nach HGB/AO). Widerrufs- und Support-Einträge nur solange zur Bearbeitung und Nachweispflicht erforderlich."
                : locale === "nl"
                  ? "Accountgegevens en concepten totdat je ze zelf verwijdert. Order- en factuurgegevens conform wettelijke bewaarplichten (doorgaans 6 tot 10 jaar). Herroepings- en supportverzoeken alleen zolang nodig voor afhandeling."
                  : "Account data and drafts remain until deleted by you. Order and invoice records are kept for statutory retention periods (typically 6–10 years). Support and withdrawal requests are kept only as long as required."}
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">
              5. {locale === "de" ? "Ihre Rechte & Beschwerderecht" : locale === "nl" ? "Je rechten & klachtrecht" : "Your Rights & Complaints"}
            </h2>
            <p className="mt-1">
              {locale === "de"
                ? "Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit (Art. 20), Widerspruch (Art. 21) sowie Widerruf erteilter Einwilligungen. Zudem besteht ein Beschwerderecht bei einer Datenschutz-Aufsichtsbehörde (in Deutschland z. B. LDI NRW)."
                : locale === "nl"
                  ? "Je hebt recht op inzage, rectificatie, verwijdering, beperking, dataportabiliteit, bezwaar en intrekking van toestemming. Je kunt ook een klacht indienen bij een privacytoezichthouder (Autoriteit Persoonsgegevens of LDI NRW)."
                  : "You have rights of access, rectification, erasure, restriction, portability, objection and withdrawal of consent, plus the right to lodge a complaint with a supervisory authority."}
            </p>
            <p className="mt-2">
              <Link href="/cookie-einstellungen" className="font-semibold text-accent underline">
                {locale === "de" ? "Cookie-Einstellungen anpassen" : locale === "nl" ? "Cookie-instellingen beheren" : "Manage cookie settings"}
              </Link>
            </p>
          </section>
        </div>
      )}
    </LegalPageShell>
  );
}
