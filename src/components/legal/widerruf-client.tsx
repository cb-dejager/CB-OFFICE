"use client";

import { LegalPageShell } from "@/components/legal/legal-shell";
import { WiderrufForm } from "@/components/legal/widerruf-form";
import { COMPANY_LEGAL } from "@/config/company";

export function WiderrufClient() {
  return (
    <LegalPageShell
      eyebrow="§ 355 BGB"
      title={{ de: "Widerrufsrecht & Widerrufsformular", nl: "Herroepingsrecht & formulier", en: "Right of Withdrawal & Form" }}
      subtitle={{
        de: "Gesetzliche Widerrufsbelehrung für Verbraucher sowie digitales Formular zur direkten Übermittlung.",
        nl: "Wettelijke informatie over herroeping voor consumenten met direct digitaal formulier.",
        en: "Statutory consumer withdrawal notice with a digital submission form.",
      }}
    >
      {(locale) => (
        <div className="space-y-6 text-sm leading-relaxed text-ink-2">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              {locale === "de" ? "Widerrufsbelehrung" : locale === "nl" ? "Herroepingsrecht" : "Right of Withdrawal"}
            </h2>
            <p>
              {locale === "de"
                ? `Verbraucher haben das Recht, binnen 14 Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Zur Ausübung richten Sie eine eindeutige Erklärung an ${COMPANY_LEGAL.legalName} (${COMPANY_LEGAL.supportEmail}) oder nutzen das Formular unten.`
                : locale === "nl"
                  ? `Consumenten hebben het recht om binnen 14 dagen zonder opgave van redenen de overeenkomst te herroepen via ${COMPANY_LEGAL.supportEmail} of onderstaand formulier.`
                  : `Consumers have the right to withdraw within 14 days without giving any reason via ${COMPANY_LEGAL.supportEmail} or the form below.`}
            </p>
            <p className="rounded-xl border border-line bg-paper p-3.5 text-xs text-mute">
              {locale === "de"
                ? "Hinweis (§ 312g Abs. 2 Nr. 1 / § 356 Abs. 4 BGB): Bei individuell für Sie gedruckten und bereits versandten Briefen kann das Widerrufsrecht vorzeitig erlöschen, sofern die Leistung vollständig erbracht wurde."
                : locale === "nl"
                  ? "Let op: bij speciaal voor jou geprinte en reeds verzonden brieven kan het herroepingsrecht vervallen zodra de dienst volledig is uitgevoerd."
                  : "Note: For individually printed and already dispatched letters, the right of withdrawal may expire once full performance has occurred."}
            </p>
          </div>
          <WiderrufForm locale={locale} />
        </div>
      )}
    </LegalPageShell>
  );
}
