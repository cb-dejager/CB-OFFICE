"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, getFallbackSessionToken, USER_SESSION_HEADER } from "@/lib/api-client";
import { OriginalPreview } from "@/components/postal/original-preview";

type Metadata = { id: string; revision: number; snapshotId: string; sha256: string; pdfSize: number; pageCount: number; reviewAcknowledgedAt: string | null };
type Snapshot = { id: string; revision: number; sourceSha256: string };
type OpenPreview = { metadata: Metadata; file: File; url: string };

/** Saved experimental PDF, not an approval, paid order or production artifact. */
export function StoredPrintPreview({ draftId, snapshot, reviewed, addressesSaved, busy, de, onPendingChange }: {
  draftId: string; snapshot?: Snapshot; reviewed: boolean; addressesSaved: boolean; busy: boolean; de: boolean; onPendingChange: (value: boolean) => void;
}) {
  const [preview, setPreview] = useState<OpenPreview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [viewed, setViewed] = useState<{ total: number; pages: number[] }>({ total: 0, pages: [] });
  const [checked, setChecked] = useState(false);
  const recordPage = useCallback((page: number, total: number) => {
    setViewed((old) => old.total === total && old.pages.includes(page) ? old : { total, pages: old.total === total ? [...old.pages, page] : [page] });
  }, []);
  const endpoint = `/api/letter-drafts/${draftId}/print-preview`;
  const previewUrl = preview?.url;
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function openPdf(metadata: Metadata) {
    const headers = new Headers();
    const token = getFallbackSessionToken();
    if (token) headers.set(USER_SESSION_HEADER, token);
    const response = await fetch(`${endpoint}/pdf`, { headers, credentials: "same-origin", cache: "no-store", redirect: "error" });
    if (!response.ok || !crypto.subtle) throw new Error("preview unavailable");
    const data = await response.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hash !== metadata.sha256 || data.byteLength !== metadata.pdfSize) throw new Error("preview changed");
    const file = new File([data], "opgeslagen-proefvoorbeeld.pdf", { type: "application/pdf" });
    setPreview({ metadata, file, url: URL.createObjectURL(file) });
  }

  async function load(create: boolean) {
    if (pending || busy || !addressesSaved || !reviewed || (create && !snapshot)) return;
    setPending(true); onPendingChange(true); setError(""); setPreview(null); setViewed({ total: 0, pages: [] }); setChecked(false);
    try {
      const metadata = create && snapshot
        ? await api<Metadata>(endpoint, { method: "POST", json: { snapshotId: snapshot.id, revision: snapshot.revision, sourceSha256: snapshot.sourceSha256 } })
        : await api<Metadata>(endpoint);
      if (!snapshot || metadata.snapshotId !== snapshot.id || metadata.revision !== snapshot.revision) throw new Error("preview changed");
      await openPdf(metadata);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 && !create
        ? (de ? "Für diese Version wurde noch kein Beispiel gespeichert." : "Voor deze versie is nog geen proefvoorbeeld opgeslagen.")
        : err instanceof ApiError && err.code === "review_not_current"
          ? (de ? "Der Entwurf wurde geändert. Öffnen und prüfen Sie ihn erneut." : "Het concept is gewijzigd. Open en controleer het opnieuw.")
          : err instanceof ApiError && err.code === "preview_unsupported"
            ? (de ? "Das PDF oder die Adressen können für dieses Beispiel nicht verwendet werden." : "De PDF of adressen kunnen niet voor dit voorbeeld worden gebruikt.")
            : err instanceof ApiError && err.code === "preview_too_large"
              ? (de ? "Das Beispiel ist zu groß, um gespeichert zu werden." : "Het proefvoorbeeld is te groot om op te slaan.")
              : (de ? "Das gespeicherte Beispiel konnte nicht erstellt oder sicher geöffnet werden." : "Het proefvoorbeeld kon niet worden opgeslagen of veilig worden geopend."));
    } finally { setPending(false); onPendingChange(false); }
  }
  async function acknowledge() {
    if (!current || pending || busy || !checked || !allPagesViewed) return;
    setPending(true); onPendingChange(true); setError("");
    try {
      const { id, snapshotId, revision, sha256 } = current.metadata;
      const response = await api<{ acknowledgedAt: string }>(`${endpoint}/review`, { method: "POST", json: { previewId: id, snapshotId, revision, sha256, acknowledged: true } });
      setPreview((old) => old && old.metadata.id === id ? { ...old, metadata: { ...old.metadata, reviewAcknowledgedAt: response.acknowledgedAt } } : old);
      setChecked(false);
    } catch {
      setError(de ? "Die Prüfung konnte nicht gespeichert werden. Öffnen Sie das aktuelle Beispiel erneut." : "De controle kon niet worden opgeslagen. Open het actuele voorbeeld opnieuw.");
    } finally { setPending(false); onPendingChange(false); }
  }
  const current = addressesSaved && reviewed && snapshot && preview?.metadata.snapshotId === snapshot.id && preview.metadata.revision === snapshot.revision ? preview : null;
  const allPagesViewed = Boolean(current && viewed.total === current.metadata.pageCount && viewed.pages.length === current.metadata.pageCount);
  return <section aria-label={de ? "Gespeichertes Probeexemplar" : "Opgeslagen proefvoorbeeld"} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
    <h3 className="font-semibold">{de ? "Gespeichertes Probeexemplar" : "Opgeslagen proefvoorbeeld"}</h3>
    <p className="text-sm leading-relaxed text-amber-950">{de ? "Optional: Erstellen und speichern Sie ein PDF mit Adressblatt und Kopien Ihrer Briefseiten. Die Datei bleibt bis zur Adressänderung oder Löschung des Entwurfs gespeichert; Backups können länger bestehen. Vergleichen Sie alle Seiten mit dem Original: Darstellung und Druck können abweichen. Dies ist keine Druckfreigabe oder Bestellung." : "Optioneel: maak en bewaar één PDF met adresblad en kopieën van je briefpagina’s. Het bestand blijft bewaard tot je de adressen wijzigt of het concept verwijdert; back-ups kunnen langer bestaan. Vergelijk alle pagina’s met het origineel: weergave en afdruk kunnen afwijken. Dit is geen drukakkoord of bestelling."}</p>
    <p className="text-sm text-mute">{de ? "Speichern Sie zuerst eine Kontrollversion des geprüften Originals und der Adressen." : "Bewaar eerst een controleversie van het gecontroleerde origineel en de adressen."}</p>
    <div className="flex flex-wrap gap-3"><button type="button" disabled={pending || busy || !snapshot || !reviewed || !addressesSaved} onClick={() => load(true)} className="min-h-11 rounded-full bg-graphite px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? (de ? "Wird geladen…" : "Bezig…") : (de ? "Probeexemplar speichern" : "Proefvoorbeeld bewaren")}</button>
      <button type="button" disabled={pending || busy || !snapshot || !reviewed || !addressesSaved} onClick={() => load(false)} className="min-h-11 rounded-full border border-line bg-white px-5 py-2 text-sm font-semibold disabled:opacity-50">{de ? "Gespeichertes Beispiel öffnen" : "Bewaard voorbeeld openen"}</button></div>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {current && <div className="space-y-3"><a href={current.url} download="opgeslagen-proefvoorbeeld.pdf" className="inline-block text-sm font-semibold text-accent underline">{de ? "Gespeichertes Beispiel herunterladen" : "Bewaard voorbeeld downloaden"}</a><OriginalPreview key={current.url} file={current.file} variant="packet" onPageRendered={recordPage} />
      {current.metadata.reviewAcknowledgedAt ? <p role="status" className="text-sm">{de ? "Ihre Prüfung dieses vorläufigen Beispiels wurde gespeichert. Keine Druckfreigabe und keine Bestellung." : "Je controle van dit voorlopige voorbeeld is opgeslagen. Geen drukakkoord en geen bestelling."}</p> : <>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" disabled={!allPagesViewed || pending || busy} checked={checked} onChange={(event) => setChecked(event.target.checked)} /><span>{de ? "Ich habe alle Seiten dieses vorläufigen Beispiels mit dem Original verglichen." : "Ik heb alle pagina’s van dit voorlopige voorbeeld vergeleken met het origineel."}</span></label>
        <button type="button" className="min-h-11 rounded-full bg-graphite px-5 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={!allPagesViewed || !checked || pending || busy} onClick={acknowledge}>{de ? "Vorläufige Kontrolle speichern" : "Voorlopige controle opslaan"}</button>
      </>}
    </div>}
  </section>;
}
