"use client";

import { useEffect, useState } from "react";
import { api, ApiError, getFallbackSessionToken, USER_SESSION_HEADER } from "@/lib/api-client";
import { StoredPrintPreview } from "@/components/postal/stored-print-preview";

type Snapshot = {
  id: string;
  revision: number;
  sourceSha256: string;
  senderAddress: string;
  recipientAddress: string;
  createdAt: string;
};

type Props = {
  draftId: string;
  revision: number;
  file: File;
  reviewed: boolean;
  addressesSaved: boolean;
  busy: boolean;
  de: boolean;
  onPendingChange: (pending: boolean) => void;
};

/** Historical source + addresses only; not a print proof or a fulfilment approval. */
export function SourceSnapshots({ draftId, revision, file, reviewed, addressesSaved, busy, de, onPendingChange }: Props) {
  const [items, setItems] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [downloadId, setDownloadId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const endpoint = `/api/letter-drafts/${draftId}/snapshots`;

  useEffect(() => {
    const controller = new AbortController();
    api<{ items: Snapshot[] }>(endpoint, { signal: controller.signal })
      .then(({ items }) => { if (!controller.signal.aborted) setItems(items); })
      .catch(() => { if (!controller.signal.aborted) setError(de ? "Gespeicherte Versionen konnten nicht geladen werden." : "Opgeslagen versies konden niet worden geladen."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, de]);

  async function createSnapshot() {
    if (busy || creating || loading || !reviewed || !addressesSaved) return;
    setCreating(true); onPendingChange(true); setError(""); setMessage("");
    try {
      if (!globalThis.crypto?.subtle) throw new Error("secure context required");
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const item = await api<Snapshot>(endpoint, { method: "POST", json: { revision, sha256 } });
      setItems((current) => [item, ...current.filter((other) => other.id !== item.id)]);
      setMessage(de ? "Kontrollversion gespeichert." : "Controleversie opgeslagen.");
    } catch (err) {
      setError(err instanceof ApiError && err.code === "review_not_current"
        ? (de ? "Der Entwurf wurde geändert. Öffnen und prüfen Sie ihn erneut." : "Het concept is gewijzigd. Open en controleer het opnieuw.")
        : err instanceof ApiError && err.code === "snapshot_limit"
          ? (de ? "Maximal fünf Kontrollversionen pro Entwurf. Löschen Sie den Entwurf, um auch seine Versionen zu löschen." : "Maximaal vijf controleversies per concept. Verwijder het concept om ook de versies te verwijderen.")
          : (de ? "Speichern fehlgeschlagen. Bitte HTTPS verwenden und erneut versuchen." : "Opslaan mislukt. Gebruik HTTPS en probeer opnieuw."));
    } finally { setCreating(false); onPendingChange(false); }
  }

  async function downloadSnapshot(id: string) {
    if (downloadId) return;
    setError(""); setDownloadId(id);
    try {
      const headers = new Headers();
      const token = getFallbackSessionToken();
      if (token) headers.set(USER_SESSION_HEADER, token);
      const response = await fetch(`${endpoint}/${id}`, { headers, credentials: "same-origin", cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error("download failed");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = "origineel.pdf"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError(de ? "Herunterladen fehlgeschlagen." : "Downloaden mislukt."); }
    finally { setDownloadId(null); }
  }

  return <div className="space-y-3 rounded-xl border border-line p-4">
    <h3 className="font-semibold">{de ? "Gespeicherte Kontrollversionen" : "Opgeslagen controleversies"}</h3>
    <p className="text-sm leading-relaxed text-mute">{de ? "Optional: Speichern Sie die geprüften Adressen und einen Verweis auf das unveränderte Original. Alte Adressen bleiben bis zum Löschen des Entwurfs gespeichert (höchstens fünf Versionen). Dies ist weder eine formatierte Druckvorlage noch eine Druckfreigabe oder Bestellung." : "Optioneel: bewaar de gecontroleerde adressen en een verwijzing naar het ongewijzigde origineel. Oude adressen blijven bewaard tot je het concept verwijdert (maximaal vijf versies). Dit is geen opgemaakte drukproef, drukakkoord of bestelling."}</p>
    <button type="button" onClick={createSnapshot} disabled={busy || loading || creating || !reviewed || !addressesSaved} className="min-h-11 rounded-full bg-graphite px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{creating ? (de ? "Speichern…" : "Opslaan…") : (de ? "Kontrollversion speichern" : "Controleversie opslaan")}</button>
    {!reviewed && <p className="text-sm text-mute">{de ? "Prüfen und speichern Sie zuerst Original und Adressen." : "Controleer en bewaar eerst het origineel en de adressen."}</p>}
    {loading ? <p className="text-sm text-mute">{de ? "Wird geladen…" : "Laden…"}</p> : items.length === 0 ? <p className="text-sm text-mute">{de ? "Noch keine Kontrollversionen." : "Nog geen controleversies."}</p> : <ul className="space-y-3">{items.map((item) => <li key={item.id} className="rounded-xl border border-line p-3 text-sm">
      <p className="font-semibold">{de ? `Adressversion ${item.revision}` : `Adresversie ${item.revision}`} {item.revision === revision && (de ? "· aktuell gespeichert" : "· huidig opgeslagen")}</p>
      <details className="mt-2"><summary className="cursor-pointer font-semibold">{de ? "Gespeicherte Adressen anzeigen" : "Opgeslagen adressen tonen"}</summary><div className="mt-2 grid gap-3 sm:grid-cols-2"><div><span className="font-semibold">{de ? "Absender" : "Verzender"}</span><p className="whitespace-pre-wrap break-words">{item.senderAddress}</p></div><div><span className="font-semibold">{de ? "Empfänger" : "Ontvanger"}</span><p className="whitespace-pre-wrap break-words">{item.recipientAddress}</p></div></div></details>
      <button type="button" disabled={Boolean(downloadId)} onClick={() => downloadSnapshot(item.id)} className="mt-3 min-h-11 font-semibold text-accent underline disabled:opacity-50">{downloadId === item.id ? (de ? "Wird geladen…" : "Downloaden…") : (de ? "Original dieser Version herunterladen" : "Origineel van deze versie downloaden")}</button>
    </li>)}</ul>}
    <StoredPrintPreview key={`${draftId}-${revision}`} draftId={draftId} snapshot={items.find((item) => item.revision === revision)} reviewed={reviewed} addressesSaved={addressesSaved} busy={busy || creating || loading} de={de} onPendingChange={onPendingChange} />
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {message && <p role="status" className="text-sm text-mint-deep">{message}</p>}
  </div>;
}
