"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { InspectedProduct } from "@/lib/postal/deutsche-post/products";

type Catalogue = { success: true; count: number; truncated: boolean; products: InspectedProduct[]; retrievedAt: string } | { success: false; reason: string };

export function DeutschePostCatalogue({ de, disabled }: { de: boolean; disabled: boolean }) {
  const [loading, setLoading] = useState(false);
  const [catalogue, setCatalogue] = useState<Extract<Catalogue, { success: true }> | null>(null);
  const [error, setError] = useState(false);
  async function load() {
    setLoading(true);
    setCatalogue(null);
    setError(false);
    try {
      const result = await api<Catalogue>("/api/admin/settings/deutsche-post-products", { method: "POST" });
      if (result.success) setCatalogue(result);
      else setError(true);
    } catch { setError(true); }
    finally { setLoading(false); }
  }
  const missing = de ? "Nicht angegeben" : "Niet opgegeven";
  return <div className="space-y-3 border-t border-line pt-5">
    <Button type="button" variant="secondary" disabled={disabled || loading} onClick={load}>{loading ? (de ? "Laden…" : "Ophalen…") : (de ? "Produktübersicht abrufen" : "Productoverzicht ophalen")}</Button>
    <p className="text-xs text-mute">{de ? "Nur zur manuellen Prüfung; weder Produktauswahl noch Preisgültigkeit, Eignung oder Portokasse werden geprüft. Keine Bestellung oder Frankierung." : "Alleen voor handmatige controle; productkeuze, prijsgeldigheid, geschiktheid en Portokasse worden niet gecontroleerd. Geen bestelling of frankering."}</p>
    {error && <p role="alert" className="text-sm text-mute">{de ? "Abruf fehlgeschlagen. Bitte den Verbindungstest ausführen." : "Ophalen mislukt. Voer de verbindingstest uit."}</p>}
    {catalogue && <div className="space-y-3">
      <p role="status" className="text-sm text-mute">{de ? `${catalogue.count} Einträge abgerufen` : `${catalogue.count} vermeldingen opgehaald`} · {new Date(catalogue.retrievedAt).toLocaleString(de ? "de-DE" : "nl-NL")} {catalogue.truncated && (de ? "· Nur die ersten 200 angezeigt" : "· Alleen de eerste 200 weergegeven")}</p>
      <div className="max-h-[36rem] space-y-3 overflow-y-auto">
        {catalogue.products.map((product, index) => <article key={index} className="rounded-xl border border-line p-4 text-sm">
          <p className="font-semibold">{product.name ?? missing}</p>
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            <div><dt className="inline font-medium">{de ? "Externe Produkt-ID: " : "Externe product-ID: "}</dt><dd className="inline">{product.code ?? missing}</dd></div>
            <div><dt className="inline font-medium">{de ? "Bruttopreis laut API: " : "Brutoprijs volgens API: "}</dt><dd className="inline">{product.grossPrice !== null ? `${product.grossPrice} ${product.currency ?? missing}` : missing}</dd></div>
            <div><dt className="inline font-medium">{de ? "Transport: " : "Transport: "}</dt><dd className="inline">{product.transport ?? missing}</dd></div>
            <div><dt className="inline font-medium">{de ? "Gewicht in g (min–max): " : "Gewicht in g (min–max): "}</dt><dd className="inline">{product.minWeight ?? missing} – {product.maxWeight ?? missing}</dd></div>
            <div><dt className="inline font-medium">{de ? "Produktgültigkeit: " : "Productgeldigheid: "}</dt><dd className="inline">{product.startDate ?? missing} – {product.endDate ?? missing}</dd></div>
            <div><dt className="inline font-medium">{de ? "Preisgültigkeit: " : "Prijsgeldigheid: "}</dt><dd className="inline">{product.priceStartDate ?? missing} – {product.priceEndDate ?? missing}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-mute">{product.mappingInvalidFields.length ? (de ? `Für die experimentelle Feldzuordnung fehlen oder widersprechen sich: ${product.mappingInvalidFields.join(", ")}.` : `Voor de experimentele veldkoppeling ontbreken of conflicteren: ${product.mappingInvalidFields.join(", ")}.`) : (de ? "Feldzuordnung vollständig; Gültigkeit und Eignung nicht geprüft." : "Veldkoppeling volledig; geldigheid en geschiktheid niet gecontroleerd.")}</p>
        </article>)}
      </div>
    </div>}
  </div>;
}
