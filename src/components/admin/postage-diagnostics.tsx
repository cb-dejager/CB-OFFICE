"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api-client";

type Item = { id: string; orderId: string; state: string; startedAt: string | null; cartRecordedAt: string | null; checkoutStartedAt: string | null; unknownAt: string | null };

/** Visibility only: this cannot establish whether DHL charged or printed a mark. */
export function PostageDiagnostics({ de }: { de: boolean }) {
  const [result, setResult] = useState<{ items: Item[]; truncated: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [observing, setObserving] = useState<string | null>(null);
  const [observations, setObservations] = useState<Record<string, { ok: boolean; voucherCount?: number }>>({});
  async function load() {
    setBusy(true); setError(false); setResult(null); setObservations({});
    try {
      setResult(await api<{ items: Item[]; truncated: boolean }>("/api/admin/settings/postage-diagnostics"));
    } catch { setError(true); } finally { setBusy(false); }
  }
  async function observe(jobId: string) {
    setObserving(jobId);
    try {
      const result = await api<{ ok: true; voucherCount: number } | { ok: false }>("/api/admin/settings/postage-observation", { method: "POST", json: { jobId } });
      setObservations((old) => ({ ...old, [jobId]: result }));
    } catch { setObservations((old) => ({ ...old, [jobId]: { ok: false } })); }
    finally { setObserving(null); }
  }
  return <section className="space-y-3 rounded-2xl border border-[#6f42ec2b] p-4">
    <h3 className="font-semibold">{de ? "Experimentelles Porto-Protokoll" : "Experimenteel portoregister"}</h3>
    <p className="text-sm text-mute">{de ? "Nur experimentelles lokales Register: keine Bestätigung durch DHL. Auch laufende Vorgänge erscheinen hier. Eine leere Liste beweist keinen fehlenden Kauf. Unbekannte Ergebnisse niemals automatisch erneut kaufen; manuelle Klärung ist noch nicht implementiert." : "Alleen experimenteel lokaal register: geen bevestiging van DHL. Ook lopende pogingen staan hier. Een lege lijst bewijst niet dat er geen aankoop is geweest. Koop bij een onbekende uitkomst nooit automatisch opnieuw; handmatige afhandeling is nog niet ingebouwd."}</p>
    <Button type="button" variant="secondary" disabled={busy || observing !== null} onClick={load}>{de ? "Protokoll anzeigen" : "Register bekijken"}</Button>
    {error && <p role="alert">{de ? "Protokoll nicht verfügbar." : "Register niet beschikbaar."}</p>}
    {result && <div role="status" className="space-y-2 text-sm">
      <p>{de ? `${result.items.length} Einträge angezeigt${result.truncated ? " (weitere vorhanden)" : ""}.` : `${result.items.length} vermeldingen getoond${result.truncated ? " (meer aanwezig)" : ""}.`}</p>
      {result.items.map((item) => <div className="break-all rounded-lg bg-canvas p-3" key={item.id}>
        <p>Order: {item.orderId} · Job: {item.id}</p>
        <p>Status: {item.state}</p>
        <p>Start: {item.startedAt ?? "—"} · Cart: {item.cartRecordedAt ?? "—"} · Checkout: {item.checkoutStartedAt ?? "—"} · Unknown: {item.unknownAt ?? "—"}</p>
        {item.cartRecordedAt && (item.state === "checkout_started" || item.state === "unknown") && <>
          <Button type="button" variant="secondary" disabled={busy || observing !== null} onClick={() => observe(item.id)}>{de ? "DHL-Warenkorb nur lesen" : "DHL-winkelwagen alleen lezen"}</Button>
          <p>{de ? "Ruft mit den aktuell gespeicherten Zugangsdaten bei DHL ab; kein Kauf und keine Statusänderung. Ergebnis ist kein Zahlungs- oder Drucknachweis; auch ein Fehler beweist keinen fehlenden Kauf." : "Haalt gegevens bij DHL op met de momenteel opgeslagen toegangsgegevens; geen aankoop of statuswijziging. De uitkomst bewijst geen betaling of drukgeschiktheid; ook een fout bewijst geen ontbrekende aankoop."}</p>
          {observations[item.id] && <p role="status">{observations[item.id].ok
            ? (de ? `Passende Warenkorb-Antwort mit ${observations[item.id].voucherCount} Marken-ID(s) empfangen; manuelle Prüfung erforderlich.` : `Passend winkelwagenantwoord met ${observations[item.id].voucherCount} zegel-ID(s) ontvangen; handmatige controle vereist.`)
            : (de ? "Abruf ergebnislos; nicht erneut kaufen." : "Opvraag zonder uitsluitsel; niet opnieuw kopen.")}</p>}
        </>}
      </div>)}
    </div>}
  </section>;
}
