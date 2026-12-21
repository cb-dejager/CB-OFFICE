"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { PageFormatInfo } from "@/lib/postal/deutsche-post/internetmarke-auth";

type Response = { ok: true; count: number; truncated: boolean; formats: PageFormatInfo[] } | { ok: false; reason: string };

export function InternetmarkeFormats({ de, disabled }: { de: boolean; disabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [formats, setFormats] = useState<Extract<Response, { ok: true }> | null>(null);
  const [failed, setFailed] = useState(false);
  async function load() {
    setBusy(true); setFormats(null); setFailed(false);
    try {
      const result = await api<Response>("/api/admin/settings/internetmarke-formats", { method: "POST" });
      if (result.ok) setFormats(result); else setFailed(true);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  const missing = de ? "Nicht angegeben" : "Niet opgegeven";
  return <section className="space-y-3 border-t border-line pt-5" aria-labelledby="internetmarke-formats-title">
    <h3 id="internetmarke-formats-title" className="font-semibold">{de ? "INTERNETMARKE-Druckformate" : "INTERNETMARKE-printformaten"}</h3>
    <p className="text-xs text-mute">{de ? "Nur lesender Abruf der DHL-Formate. Das Seitenformat ist nicht automatisch die Größe der Marke oder des Briefumschlagfensters. Kein Kauf und keine Druckfreigabe." : "Alleen-lezen overzicht van DHL-formaten. Het paginaformaat is niet automatisch de grootte van de frankering of het envelopvenster. Geen aankoop of drukgoedkeuring."}</p>
    <Button type="button" variant="secondary" disabled={disabled || busy} onClick={load}>{busy ? (de ? "Laden…" : "Ophalen…") : (de ? "Druckformate abrufen" : "Printformaten ophalen")}</Button>
    {failed && <p role="alert" className="text-sm text-mute">{de ? "Abruf fehlgeschlagen. Portokasse-Anmeldung und Verbindung prüfen." : "Ophalen mislukt. Controleer de Portokasse-aanmelding en verbinding."}</p>}
    {formats && <div className="space-y-3"><p role="status" className="text-sm text-mute">{de ? `${formats.count} Formate empfangen` : `${formats.count} formaten ontvangen`}{formats.truncated && (de ? " · Nur die ersten 200 angezeigt" : " · Alleen de eerste 200 getoond")}</p>
      <div className="max-h-96 space-y-2 overflow-y-auto">{formats.formats.map((format, index) => <article className="rounded-xl border border-line p-3 text-sm" key={index}>
        <p className="font-semibold">{format.name ?? missing}</p>
        <p>ID: {format.id ?? missing} · {de ? "Typ" : "Type"}: {format.pageType ?? missing} · {de ? "Adresse möglich" : "Adres mogelijk"}: {format.addressPossible === null ? missing : format.addressPossible ? (de ? "Ja" : "Ja") : (de ? "Nein" : "Nee")}</p>
        <p>{de ? "Seite in mm" : "Pagina in mm"}: {format.widthMm ?? missing} × {format.heightMm ?? missing} · {format.orientation ?? missing} · {de ? "Raster" : "Raster"}: {format.columns ?? missing} × {format.rows ?? missing}</p>
      </article>)}</div>
    </div>}
  </section>;
}
