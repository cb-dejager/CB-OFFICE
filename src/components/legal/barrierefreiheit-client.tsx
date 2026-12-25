"use client";

import { LegalPageShell } from "@/components/legal/legal-shell";
import { COMPANY_LEGAL } from "@/config/company";

export function BarrierefreiheitClient() {
  return (
    <LegalPageShell
      eyebrow="WCAG 2.1 AA"
      title={{ de: "Erklärung zur Barrierefreiheit", nl: "Toegankelijkheidsverklaring", en: "Accessibility Statement" }}
      subtitle={{
        de: "Stand der Vereinbarkeit mit den Anforderungen an eine barrierefreie Nutzung.",
        nl: "Status van onze naleving van toegankelijkheidsrichtlijnen.",
        en: "Status of our conformance with digital accessibility standards.",
      }}
    >
      {(locale) => (
        <div className="space-y-4 text-sm leading-relaxed text-ink-2">
          <p>
            {locale === "de"
              ? "CollaBrains PostAI ist bestrebt, diese Anwendung im Einklang mit den Grundsätzen der WCAG 2.1 Stufe AA zugänglich zu gestalten. Dazu gehören Tastaturnavigation, sichtbare Fokus-Markierungen (:focus-visible), ein Skip-Link zum Hauptinhalt sowie semantische Formularbeschriftungen."
              : locale === "nl"
                ? "CollaBrains PostAI streeft ernaar deze applicatie toegankelijk te maken volgens WCAG 2.1 niveau AA, met toetsenbordnavigatie, duidelijke focusmarkeringen (:focus-visible), een skip-link en semantische labels."
                : "CollaBrains PostAI aims to conform to WCAG 2.1 Level AA, including keyboard navigation, visible :focus-visible rings, a skip-to-content link, and semantic form labels."}
          </p>
          <p>
            {locale === "de"
              ? "Sollten Sie auf Barrieren stoßen (z. B. beim Hochladen eines PDFs oder im Bestellprozess), melden Sie diese bitte an "
              : locale === "nl"
                ? "Loop je tegen een toegankelijkheidsprobleem aan? Meld dit dan via "
                : "If you encounter any accessibility barriers, please contact "}
            <a href={`mailto:${COMPANY_LEGAL.supportEmail}`} className="font-semibold text-accent underline">
              {COMPANY_LEGAL.supportEmail}
            </a>
            . {COMPANY_LEGAL.responseSla[locale]}.
          </p>
        </div>
      )}
    </LegalPageShell>
  );
}
