"use client";

import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/api-client";

type Result = { ok: boolean; reason?: string; invalidFields?: string[]; referenceDay?: string; postageGrossCents?: number };
type FieldName = "externalId" | "weightG" | "lengthMm" | "widthMm" | "heightMm";
const initial: Record<FieldName, string> = { externalId: "", weightG: "", lengthMm: "", widthMm: "", heightMm: "" };

export function DeutschePostDryRun({ de, disabled }: { de: boolean; disabled: boolean }) {
  const [fields, setFields] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const { externalId, weightG, lengthMm, widthMm, heightMm } = fields;
      const values = [weightG, lengthMm, widthMm, heightMm];
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(externalId) || values.some((value) => !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 1_000_000)) {
        setResult({ ok: false, reason: "invalid_input" });
        return;
      }
      const response = await api<Result>("/api/admin/settings/deutsche-post-products/dry-run", { method: "POST", json: { externalId, shipment: { weightG: Number(weightG), lengthMm: Number(lengthMm), widthMm: Number(widthMm), heightMm: Number(heightMm) } } });
      if (response.ok && (!Number.isSafeInteger(response.postageGrossCents) || (response.postageGrossCents ?? 0) <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(response.referenceDay ?? ""))) setResult({ ok: false, reason: "request_failed" });
      else setResult(response);
    } catch { setResult({ ok: false, reason: "request_failed" }); }
    finally { setBusy(false); }
  }
  const labels: { key: FieldName; label: string }[] = [
    { key: "externalId", label: de ? "Externe Produkt-ID" : "Externe product-ID" },
    { key: "weightG", label: de ? "Gesamtgewicht (g)" : "Totaalgewicht (g)" },
    { key: "lengthMm", label: de ? "Länge (mm)" : "Lengte (mm)" },
    { key: "widthMm", label: de ? "Breite (mm)" : "Breedte (mm)" },
    { key: "heightMm", label: de ? "Dicke (mm)" : "Dikte (mm)" },
  ];
  const reasons: Record<string, string> = {
    invalid_input: de ? "Produkt-ID und alle Maße als positive ganze Zahlen eingeben." : "Vul de product-ID en alle maten als positieve gehele getallen in.",
    missing_fields: de ? "Die API-Daten sind für diese Prüfung unvollständig oder widersprüchlich." : "De API-gegevens zijn voor deze controle onvolledig of tegenstrijdig.",
    unreviewed_product: de ? "Die Produkt-ID wurde nicht gefunden." : "De product-ID is niet gevonden.",
    ambiguous_product: de ? "Die Produkt-ID ist nicht eindeutig." : "De product-ID is niet uniek.",
    incomplete_product: de ? "Währung, Transport oder Daten sind für diese Prüfung ungeeignet." : "Valuta, transport of gegevens zijn voor deze controle ongeschikt.",
    stale_catalogue: de ? "Die Abfrage ist veraltet oder überschreitet den Tageswechsel. Erneut versuchen." : "De aanvraag is verouderd of loopt over de daggrens. Probeer opnieuw.",
    not_applicable: de ? "Die Daten passen nicht zu Datum, Gewicht oder Maßen." : "De gegevens passen niet bij datum, gewicht of maten.",
    invalid_price: de ? "Der Bruttopreis ist für diese Prüfung nicht verwendbar." : "De brutoprijs is voor deze controle niet bruikbaar.",
  };
  return <section className="space-y-3 border-t border-line pt-5" aria-labelledby="tariff-dry-run-title">
    <h3 id="tariff-dry-run-title" className="font-semibold">{de ? "Experimentelle Produktprüfung" : "Experimentele productcontrole"}</h3>
    <p className="text-xs text-mute">{de ? "Nur für den heutigen Berliner Kalendertag und vollständig verpackte Sendungen. Kein Nachweis für Produktauswahl, Zusatzleistungen, zukünftige Tage, Kundentarif oder Bestellung." : "Alleen voor de huidige Berlijnse kalenderdag en volledig verpakte zendingen. Geen bewijs voor productkeuze, aanvullende diensten, toekomstige dagen, klantprijs of bestelling."}</p>
    <div className="grid gap-3 sm:grid-cols-2">{labels.map(({ key, label }) => <Field key={key} label={label} htmlFor={`dp-dry-${key}`}><Input id={`dp-dry-${key}`} type="text" inputMode={key === "externalId" ? "text" : "numeric"} maxLength={key === "externalId" ? 100 : 7} disabled={disabled || busy} value={fields[key]} onChange={(event) => { setResult(null); setFields((current) => ({ ...current, [key]: event.target.value })); }} /></Field>)}</div>
    <Button type="button" variant="secondary" disabled={disabled || busy} onClick={run}>{busy ? (de ? "Prüfung läuft…" : "Controleren…") : (de ? "Produkt testweise prüfen" : "Product proefmatig controleren")}</Button>
    {result && <div role="status" className="rounded-xl border border-line p-3 text-sm">
      {result.ok ? (de ? `Technische Prüfung bestanden für ${result.referenceDay}; API-Bruttopreis ${(result.postageGrossCents! / 100).toFixed(2)} EUR. Keine Freigabe oder Kundenpreis.` : `Technische controle geslaagd voor ${result.referenceDay}; API-brutoprijs ${(result.postageGrossCents! / 100).toFixed(2)} EUR. Geen goedkeuring of klantprijs.`) : (reasons[result.reason ?? ""] ?? (de ? "Prüfung fehlgeschlagen; Verbindung und API-Konfiguration prüfen." : "Controle mislukt; controleer de verbinding en API-configuratie."))}
      {!result.ok && result.invalidFields?.length ? ` ${result.invalidFields.join(", ")}` : ""}
    </div>}
  </section>;
}
