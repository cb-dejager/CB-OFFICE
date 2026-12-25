"use client";

import Link from "next/link";
import { LegalPageShell } from "@/components/legal/legal-shell";

export function AgbClient() {
  return (
    <LegalPageShell
      eyebrow="AGB · B2C & B2B"
      title={{ de: "Allgemeine Geschäftsbedingungen (AGB)", nl: "Algemene voorwaarden (AGB)", en: "Terms of Service (AGB)" }}
      subtitle={{
        de: "Klare Regeln für Verbraucher (§ 13 BGB) und Unternehmer (§ 14 BGB). Aktueller Versandbereich: Deutschland.",
        nl: "Heldere voorwaarden voor consumenten en bedrijven. Huidig verzendgebied: Duitsland.",
        en: "Clear terms for consumers and businesses. Current delivery scope: Germany only.",
      }}
    >
      {(locale) => (
        <div className="space-y-5 text-sm leading-relaxed text-ink-2">
          <section>
            <h2 className="text-base font-semibold text-ink">1. {locale === "de" ? "Geltungsbereich" : locale === "nl" ? "Toepassingsgebied" : "Scope"}</h2>
            <p className="mt-1">
              {locale === "de"
                ? "Diese AGB gelten für sämtliche Bestellungen über next.collabrains.nl. Wir unterscheiden zwischen Verbrauchern (§ 13 BGB) und Unternehmern (§ 14 BGB). Für Verbraucher gelten ergänzend die gesetzlichen Widerrufs- und Gewährleistungsrechte."
                : locale === "nl"
                  ? "Deze voorwaarden gelden voor alle bestellingen via next.collabrains.nl. Er wordt onderscheid gemaakt tussen consumenten (§ 13 BGB) en zakelijke klanten (§ 14 BGB)."
                  : "These terms apply to all orders placed via next.collabrains.nl, distinguishing between consumers (§ 13 BGB) and business customers (§ 14 BGB)."}
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">2. {locale === "de" ? "Leistung & Versandgebiet (nur Deutschland)" : locale === "nl" ? "Dienstverlening & verzendgebied (alleen Duitsland)" : "Service & Delivery Area (Germany Only)"}</h2>
            <p className="mt-1">
              {locale === "de"
                ? "Die erste Live-Stufe umfasst den Druck, die Kuvertierung (DIN lang oder optional C4) und den Versand hochgeladener PDF-Briefe ausschließlich an Empfänger in Deutschland (DE→DE und NL→DE). Die Abholung erfolgt täglich an Werktagen in Deutschland; die Zustellung erfolgt durch Deutsche Post / DHL."
                : locale === "nl"
                  ? "De eerste livefase omvat het printen, couverteren (DIN lang of optioneel C4) en verzenden van geüploade PDF-brieven uitsluitend naar ontvangers in Duitsland (DE→DE en NL→DE). Ophaling vindt dagelijks op werkdagen in Duitsland plaats."
                  : "The initial live phase covers printing, enveloping (DIN lang or optional C4) and dispatch of uploaded PDF letters exclusively to recipients within Germany (DE→DE and NL→DE). Daily business-day pickup occurs in Germany."}
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">3. {locale === "de" ? "Preise, Zahlung & Steuern" : locale === "nl" ? "Prijzen, betaling & btw" : "Prices, Payment & VAT"}</h2>
            <p className="mt-1">
              {locale === "de"
                ? "Alle im Bestellvorgang angezeigten Endpreise enthalten die gesetzliche Umsatzsteuer, Druck, Umschlag, Abholung in Deutschland und das jeweilige Porto. Die Bezahlung erfolgt ausschließlich über die im Checkout aktivierten Zahlungsarten von Stripe (derzeit Karte und iDEAL)."
                : locale === "nl"
                  ? "Alle getoonde eindprijzen zijn inclusief btw, print, envelop, ophaling in Duitsland en porto. Betaling verloopt via de in de checkout geactiveerde Stripe-methoden (momenteel kaart en iDEAL)."
                  : "All displayed final prices include VAT, printing, envelope, German pickup and postage. Payment is processed solely via active Stripe methods (currently card and iDEAL)."}
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">4. {locale === "de" ? "Widerrufsrecht für Verbraucher" : locale === "nl" ? "Herroepingsrecht" : "Right of Withdrawal"}</h2>
            <p className="mt-1">
              {locale === "de"
                ? "Informationen zu Ihrem Widerrufsrecht, Ausnahmen bei sofort begonnener individueller Ausführung sowie das digitale Widerrufsformular finden Sie unter "
                : locale === "nl"
                  ? "Informatie over je herroepingsrecht en het digitale herroepingsformulier vind je op "
                  : "Details on consumer withdrawal rights and the digital withdrawal form are available at "}
              <Link href="/widerrufsrecht" className="font-semibold text-accent underline">/widerrufsrecht</Link>.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-ink">5. {locale === "de" ? "Grenzgänger NL/DE" : locale === "nl" ? "Grensarbeiders NL/DE" : "Cross-Border NL/DE"}</h2>
            <p className="mt-1">
              {locale === "de"
                ? "Für Grenzgänger zwischen den Niederlanden und Deutschland unterstützen wir zweisprachige Korrespondenz (DE/NL), deutsche DIN-5008-Fensterbriefe sowie getrennte Fristerinnerungen (inkl. APK-Erinnerungen im RDW-Modul). Wir erbringen keine Rechts- oder Steuerberatung."
                : locale === "nl"
                  ? "Voor grensarbeiders tussen Nederland en Duitsland ondersteunen we tweetalige post (DE/NL), Duitse DIN 5008-vensterbrieven en aparte termijnherinneringen (incl. APK-herinneringen via RDW). Wij geven geen juridisch of fiscaal advies."
                  : "For cross-border commuters between the Netherlands and Germany, we support bilingual correspondence (DE/NL), DIN 5008 layouts and separate deadline reminders (including RDW APK reminders). We do not provide legal or tax advice."}
            </p>
          </section>
        </div>
      )}
    </LegalPageShell>
  );
}
