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
  async function load() {
    setBusy(true); setError(false); setResult(null);
    try {
      setResult(await api<{ items: Item[]; truncated: boolean }>("/api/admin/settings/postage-diagnostics"));
    } catch { setError(true); } finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-2xl border border-[#6f42ec2b] p-4">
    <h3 className="font-semibold">{de ? "Experimentelles Porto-Protokoll" : "Experimenteel portoregister"}</h3>
    <p className="text-sm text-mute">{de ? "Nur experimentelles lokales Register: keine Bestätigung durch DHL. Auch laufende Vorgänge erscheinen hier. Eine leere Liste beweist keinen fehlenden Kauf. Unbekannte Ergebnisse niemals automatisch erneut kaufen; manuelle Klärung ist noch nicht implementiert." : "Alleen experimenteel lokaal register: geen bevestiging van DHL. Ook lopende pogingen staan hier. Een lege lijst bewijst niet dat er geen aankoop is geweest. Koop bij een onbekende uitkomst nooit automatisch opnieuw; handmatige afhandeling is nog niet ingebouwd."}</p>
    <Button type="button" variant="secondary" disabled={busy} onClick={load}>{de ? "Protokoll anzeigen" : "Register bekijken"}</Button>
    {error && <p role="alert">{de ? "Protokoll nicht verfügbar." : "Register niet beschikbaar."}</p>}
    {result && <div role="status" className="space-y-2 text-sm">
      <p>{de ? `${result.items.length} Einträge angezeigt${result.truncated ? " (weitere vorhanden)" : ""}.` : `${result.items.length} vermeldingen getoond${result.truncated ? " (meer aanwezig)" : ""}.`}</p>
      {result.items.map((item) => <div className="break-all rounded-lg bg-canvas p-3" key={item.id}>
        <p>Order: {item.orderId} · Job: {item.id}</p>
        <p>Status: {item.state}</p>
        <p>Start: {item.startedAt ?? "—"} · Cart: {item.cartRecordedAt ?? "—"} · Checkout: {item.checkoutStartedAt ?? "—"} · Unknown: {item.unknownAt ?? "—"}</p>
      </div>)}
    </div>}
  </section>;
}
