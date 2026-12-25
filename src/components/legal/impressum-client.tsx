"use client";

import { LegalPageShell } from "@/components/legal/legal-shell";
import { COMPANY_LEGAL } from "@/config/company";

export function ImpressumClient() {
  return (
    <LegalPageShell
      eyebrow="§ 5 DDG · § 18 MStV"
      title={{ de: "Impressum", nl: "Impressum / Colofon", en: "Imprint (Legal Notice)" }}
      subtitle={{
        de: "Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG) — zentral verwaltet in src/config/company.ts.",
        nl: "Verplichte bedrijfsgegevens volgens het Duitse DDG — centraal beheerd in src/config/company.ts.",
        en: "Statutory disclosures under the German Digital Services Act (DDG) — centrally configured in src/config/company.ts.",
      }}
    >
      {(locale) => (
        <div className="space-y-6 text-sm leading-relaxed text-ink-2">
          <section className="space-y-1.5">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Diensteanbieter" : locale === "nl" ? "Aanbieder" : "Service Provider"}
            </h2>
            <p className="font-semibold text-ink">{COMPANY_LEGAL.legalName}</p>
            <p>{COMPANY_LEGAL.streetAddress}</p>
            <p>{COMPANY_LEGAL.postalCity}</p>
            <p>{COMPANY_LEGAL.country}</p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Vertreten durch" : locale === "nl" ? "Vertegenwoordigd door" : "Represented by"}
            </h2>
            <p>{locale === "de" ? "Geschäftsführung" : locale === "nl" ? "Directie" : "Managing Director"}: {COMPANY_LEGAL.managingDirector}</p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Kontakt" : locale === "nl" ? "Contact" : "Contact"}
            </h2>
            <p>
              E-Mail:{" "}
              <a className="font-semibold text-accent underline" href={`mailto:${COMPANY_LEGAL.supportEmail}`}>
                {COMPANY_LEGAL.supportEmail}
              </a>
            </p>
            <p className="text-mute">{COMPANY_LEGAL.responseSla[locale]}</p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Handelsregister & Umsatzsteuer" : locale === "nl" ? "Handelsregister & btw" : "Commercial Register & VAT"}
            </h2>
            <p>{locale === "de" ? "Registergericht" : locale === "nl" ? "Rechtbank" : "Register court"}: {COMPANY_LEGAL.registerCourt}</p>
            <p>{locale === "de" ? "Registernummer" : locale === "nl" ? "Registernummer" : "Register number"}: {COMPANY_LEGAL.registerNumber}</p>
            <p>{locale === "de" ? "USt-IdNr." : locale === "nl" ? "Btw-nummer" : "VAT ID"}: {COMPANY_LEGAL.vatId}</p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV" : locale === "nl" ? "Verantwoordelijk voor inhoud" : "Editorial Responsibility"}
            </h2>
            <p>{COMPANY_LEGAL.contentResponsible}</p>
          </section>

          <section className="space-y-1.5 border-t border-line pt-4 text-xs text-mute">
            <h2 className="font-semibold text-ink">
              {locale === "de" ? "Verbraucherstreitbeilegung" : locale === "nl" ? "Geschillenbeslechting" : "Dispute Resolution"}
            </h2>
            <p>
              {locale === "de"
                ? "Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen."
                : locale === "nl"
                  ? "Wij zijn niet verplicht en niet bereid deel te nemen aan geschillenbeslechting bij een consumentengeschillencommissie."
                  : "We are neither obliged nor willing to participate in dispute resolution proceedings before a consumer arbitration board."}
            </p>
          </section>
        </div>
      )}
    </LegalPageShell>
  );
}
