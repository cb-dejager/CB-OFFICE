"use client";

import { useState } from "react";
import { ChevronDown, MapPin } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { buildDomesticTariffQuote } from "@/lib/postal/deutsche-post/tariff-quote";
import { formatMoney } from "@/lib/pricing";
import { trackEvent } from "@/lib/analytics";

/**
 * Calm, factual explanation of why domestic German pickup via Deutsche Post / DHL
 * is cheaper than sending internationally via PostNL. Zero dark patterns, zero fake
 * comparison numbers (PostNL tariff is only displayed when verified via env var).
 */
export function WhyCheaperCard({ compact = false }: { compact?: boolean }) {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [open, setOpen] = useState(false);

  const quote = buildDomesticTariffQuote({ method: "standard", pages: 1 });
  const verifiedPostNl = quote.verifiedPostNlComparisonCents;

  return (
    <section
      aria-label={isDe ? "Warum günstiger als PostNL?" : "Waarom goedkoper dan PostNL?"}
      className={`rounded-2xl border border-line bg-paper/90 ${compact ? "p-4" : "p-5 sm:p-6"}`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-mint text-mint-deep">
          <MapPin className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className={`${compact ? "text-sm" : "text-base"} font-semibold text-ink`}>
            {isDe ? "Warum günstiger als PostNL?" : "Waarom goedkoper dan PostNL?"}
          </h3>
          <p className="text-sm leading-relaxed text-ink-2">
            {isDe
              ? "Durch unsere direkte Anbindung an die Deutsche Post / DHL API wird jeder Brief lokal in Deutschland abgeholt und im Inland zugestellt – ohne teures Auslandsporto."
              : "Via onze directe koppeling met de Deutsche Post / DHL API wordt elke brief lokaal in Duitsland opgehaald en binnenlands bezorgd — zonder duur internationaal porto."}
          </p>
          <ul className="space-y-1 text-sm text-mute">
            <li>• {isDe ? "Wir holen Ihre Briefe täglich in Deutschland ab." : "We halen brieven dagelijks lokaal in Duitsland op."}</li>
            <li>• {isDe ? "Versand erfolgt innerhalb Deutschlands – kein internationaler Versand nötig." : "Verzending vindt plaats binnen Duitsland — geen internationaal porto nodig."}</li>
            <li>• {isDe ? "Das ist deutlich günstiger als eine internationale Sendung über PostNL." : "Dat is aanzienlijk goedkoper dan een internationale zending via PostNL."}</li>
          </ul>

          <div className="pt-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => {
                const next = !open;
                setOpen(next);
                trackEvent("why_cheaper_toggle", { label: next ? "open" : "close" });
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-deep"
            >
              <ChevronDown className={`size-3.5 transition ${open ? "rotate-180" : ""}`} aria-hidden />
              {isDe ? "Vergleich anzeigen" : "Vergelijking tonen"}
            </button>
          </div>

          {open && (
            <div className="mt-2 overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-canvas text-mute">
                  <tr>
                    <th className="px-3 py-2 font-semibold">{isDe ? "Versandweg" : "Verzendroute"}</th>
                    <th className="px-3 py-2 font-semibold">{isDe ? "Tarifart" : "Tarieftype"}</th>
                    <th className="px-3 py-2 text-right font-semibold">{isDe ? "Preis" : "Prijs"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-ink-2">
                  <tr>
                    <td className="px-3 py-2">{isDe ? "Über PostNL (international)" : "Via PostNL (internationaal)"}</td>
                    <td className="px-3 py-2 text-mute">{isDe ? "Auslandssendung NL → DE" : "Internationale zending NL → DE"}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">
                      {verifiedPostNl !== null
                        ? formatMoney(verifiedPostNl, locale)
                        : isDe
                          ? "Tagesaktuell bei PostNL prüfen"
                          : "Actueel tarief bij PostNL"}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50/50 font-semibold text-ink">
                    <td className="px-3 py-2">{isDe ? "Über uns (innerhalb DE)" : "Via ons (binnenlands DE)"}</td>
                    <td className="px-3 py-2 font-normal text-mute">{isDe ? "Inland inkl. Abholung & Druck" : "Binnenlands incl. ophaling & print"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatMoney(quote.effectivePriceCents, locale)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="border-t border-line px-3 py-2 text-[11px] text-mute">
                {isDe
                  ? "Quelle: derselbe Tarifkatalog wie im Checkout (Deutsche Post / DHL). Kein Fremdtarif ohne Nachweis."
                  : "Bron: dezelfde tariefcatalogus als de checkout (Deutsche Post / DHL). Geen ongeverifieerde bedragen."}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
