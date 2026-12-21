"use client";

import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/api-client";

type Result = { ok: true; imageBase64: string } | { ok: false; reason: string };

export function InternetmarkePreview({ de, disabled }: { de: boolean; disabled: boolean }) {
  const [productCode, setProductCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState(false);
  async function load() {
    setPreview(null); setError(false);
    if (!/^\d{1,10}$/.test(productCode) || Number(productCode) < 1 || Number(productCode) > 2_147_483_647) { setError(true); return; }
    setBusy(true);
    try {
      const result = await api<Result>("/api/admin/settings/internetmarke-preview", { method: "POST", json: { productCode: Number(productCode) } });
      if (result.ok && /^[A-Za-z0-9+/]+={0,2}$/.test(result.imageBase64) && result.imageBase64.length <= 2_796_204) setPreview(result.imageBase64);
      else setError(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-labelledby="internetmarke-preview-title">
    <h3 id="internetmarke-preview-title" className="font-semibold">{de ? "DHL-Musterfrankierung" : "DHL-proefvoorbeeld frankering"}</h3>
    <p className="text-sm text-amber-950">{de ? "Nur ein DHL-Vorschaubild ohne Adressen. Nicht freigemacht, nicht für den Versand und keine Druckfreigabe. Es wird kein Porto gekauft; Darstellung und Fenstergröße sind noch nicht geprüft." : "Alleen een DHL-proefafbeelding zonder adressen. Geen geldige frankering, niet voor verzending en geen drukgoedkeuring. Er wordt geen porto gekocht; weergave en venstermaat zijn nog niet gecontroleerd."}</p>
    <Field label={de ? "Produktcode" : "Productcode"} htmlFor="dp-preview-product"><Input id="dp-preview-product" inputMode="numeric" type="text" maxLength={10} disabled={disabled || busy} value={productCode} onChange={(event) => { setProductCode(event.target.value); setPreview(null); setError(false); }} /></Field>
    <Button type="button" variant="secondary" disabled={disabled || busy} onClick={load}>{busy ? (de ? "Wird abgerufen…" : "Ophalen…") : (de ? "DHL-Muster abrufen" : "DHL-proefvoorbeeld ophalen")}</Button>
    {error && <p role="alert" className="text-sm text-rose-700">{de ? "Das Muster konnte nicht sicher abgerufen werden. Produktcode, Anmeldung und unterstütztes DHL-Ausgabeformat prüfen." : "Het proefvoorbeeld kon niet veilig worden opgehaald. Controleer de productcode, aanmelding en het ondersteunde DHL-uitvoerformaat."}</p>}
    {preview && <div className="space-y-2"><p role="status" className="font-semibold text-amber-950">{de ? "MUSTER — KEINE GÜLTIGE FRANKIERUNG" : "VOORBEELD — GEEN GELDIGE FRANKERING"}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="max-w-full border border-line bg-white" alt={de ? "DHL-Muster ohne gültige Frankierung" : "DHL-proefvoorbeeld zonder geldige frankering"} src={`data:image/png;base64,${preview}`} /></div>}
  </section>;
}
