"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bell, Car, Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { trackEvent } from "@/lib/analytics";
import { formatVehicleSummary, type RdwVehicleRecord } from "@/lib/rdw/client";

interface SavedVehicle extends RdwVehicleRecord {
  id: string;
  dueOn: string;
  remindDays: number | null;
}

export function VehicleModule() {
  const { locale } = useI18n();
  const isDe = locale === "de";

  const [kenteken, setKenteken] = useState("");
  const [fin, setFin] = useState("");
  const [busyLookup, setBusyLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [draft, setDraft] = useState<RdwVehicleRecord | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [remindDays, setRemindDays] = useState<number>(14);
  const [saving, setSaving] = useState(false);
  const [vehicles, setVehicles] = useState<SavedVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function loadVehicles() {
    setLoading(true);
    try {
      const res = await fetch("/api/rdw/vehicles", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { vehicles: SavedVehicle[] };
        setVehicles(data.vehicles ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/rdw/vehicles", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { vehicles: [] }))
      .then((data: { vehicles?: SavedVehicle[] }) => {
        if (active) setVehicles(data.vehicles ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function runLookup(event: FormEvent) {
    event.preventDefault();
    if (busyLookup) return;
    setBusyLookup(true);
    setLookupError(null);
    trackEvent("rdw_lookup", { label: kenteken ? "kenteken" : "fin" });
    try {
      const params = new URLSearchParams();
      if (kenteken.trim()) params.set("kenteken", kenteken.trim());
      if (fin.trim()) params.set("fin", fin.trim());
      const res = await fetch(`/api/rdw/lookup?${params.toString()}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; vehicle?: RdwVehicleRecord };
      if (!res.ok || !data.ok || !data.vehicle) {
        if (data.code === "fin_manual_only") {
          setDraft({
            kenteken: kenteken.trim().toUpperCase() || "MANUELL",
            merk: "",
            handelsbenaming: "",
            voertuigsoort: "",
            eersteToelating: null,
            apkVervaldatum: null,
            finLast4: fin.trim().toUpperCase().slice(-4),
            note: "",
          });
          setLookupError(
            isDe
              ? "RDW Open Data sucht öffentlich nur per Kennzeichen. Du kannst das Fahrzeug aber mit den letzten 4 FIN-Zeichen manuell speichern."
              : "RDW Open Data zoekt publiek alleen op kenteken. Je kunt het voertuig met de laatste 4 tekens van je FIN/VIN handmatig opslaan.",
          );
        } else if (data.code === "not_found") {
          setLookupError(isDe ? "Kein Fahrzeug zu diesem Kennzeichen gefunden." : "Geen voertuig gevonden bij dit kenteken.");
        } else if (data.code === "upstream_unavailable" || data.code === "timeout") {
          setLookupError(
            isDe
              ? "RDW-Dienst aktuell nicht erreichbar. Du kannst die Daten unten manuell ergänzen."
              : "RDW is momenteel niet bereikbaar. Je kunt de gegevens handmatig invullen.",
          );
          if (kenteken.trim()) {
            setDraft({
              kenteken: kenteken.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""),
              merk: "",
              handelsbenaming: "",
              voertuigsoort: "",
              eersteToelating: null,
              apkVervaldatum: null,
              finLast4: fin.trim() ? fin.trim().toUpperCase().slice(-4) : null,
              note: "",
            });
          }
        } else {
          setLookupError(isDe ? "Bitte gib ein gültiges Kennzeichen (oder 17-stellige FIN) ein." : "Vul een geldig kenteken (of 17-tekens FIN/VIN) in.");
        }
        return;
      }
      setDraft(data.vehicle);
    } finally {
      setBusyLookup(false);
    }
  }

  async function saveVehicle(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    try {
      const endpoint = editingId ? `/api/rdw/vehicles/${editingId}` : "/api/rdw/vehicles";
      const res = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, remindDays }),
      });
      if (res.ok) {
        setDraft(null);
        setEditingId(null);
        setKenteken("");
        setFin("");
        await loadVehicles();
      }
    } finally {
      setSaving(false);
    }
  }

  async function removeVehicle(id: string) {
    const res = await fetch(`/api/rdw/vehicles/${id}`, { method: "DELETE" });
    if (res.ok) setVehicles((list) => list.filter((v) => v.id !== id));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="RDW Open Data"
        title={isDe ? "Fahrzeuge & APK-Erinnerungen" : "Voertuigen & APK-herinneringen"}
        description={
          isDe
            ? "Kennzeichen abfragen (opendata.rdw.nl), Fahrzeugdaten kontogeschützt speichern und APK-Termine automatisch in deiner Agenda pflegen."
            : "Kenteken opzoeken (opendata.rdw.nl), voertuiggegevens opslaan in je account en APK-herinneringen koppelen aan je agenda."
        }
      />

      <Card className="space-y-5 p-6">
        <form onSubmit={runLookup} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label={isDe ? "Kennzeichen (NL)" : "Kenteken (NL)"} htmlFor="rdw-plate">
            <Input
              id="rdw-plate"
              placeholder="bijv. G-123-BB"
              value={kenteken}
              onChange={(e) => setKenteken(e.target.value.toUpperCase())}
            />
          </Field>
          <Field label={isDe ? "FIN / VIN (optional, nur letzte 4 gespeichert)" : "FIN / VIN (optioneel, laatste 4 opgeslagen)"} htmlFor="rdw-fin">
            <Input
              id="rdw-fin"
              placeholder="17 Zeichen"
              value={fin}
              onChange={(e) => setFin(e.target.value.toUpperCase())}
            />
          </Field>
          <Button type="submit" variant="primary" loading={busyLookup} icon={<Search className="size-4" aria-hidden />}>
            {isDe ? "Abfragen" : "Opzoeken"}
          </Button>
        </form>
        {lookupError && <p role="status" className="rounded-xl bg-brand-50 p-3 text-xs text-brand-900">{lookupError}</p>}

        {draft && (
          <form onSubmit={saveVehicle} className="space-y-4 rounded-2xl border border-line bg-paper p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Car className="size-4 text-accent" aria-hidden />
              {draft.kenteken}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={isDe ? "Marke" : "Merk"} htmlFor="v-merk">
                <Input id="v-merk" value={draft.merk} onChange={(e) => setDraft({ ...draft, merk: e.target.value })} />
              </Field>
              <Field label={isDe ? "Modell" : "Model"} htmlFor="v-model">
                <Input id="v-model" value={draft.handelsbenaming} onChange={(e) => setDraft({ ...draft, handelsbenaming: e.target.value })} />
              </Field>
              <Field label={isDe ? "APK-Ablaufdatum" : "APK-vervaldatum"} htmlFor="v-apk">
                <Input
                  id="v-apk"
                  type="date"
                  value={draft.apkVervaldatum ?? ""}
                  onChange={(e) => setDraft({ ...draft, apkVervaldatum: e.target.value || null })}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field label={isDe ? "Erinnerung (Tage vorher)" : "Herinnering (dagen vooraf)"} htmlFor="v-remind">
                <select
                  id="v-remind"
                  value={remindDays}
                  onChange={(e) => setRemindDays(Number(e.target.value))}
                  className="h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-sm text-ink"
                >
                  {[1, 3, 7, 14].map((d) => (
                    <option key={d} value={d}>{d} {isDe ? "Tage" : "dagen"}</option>
                  ))}
                </select>
              </Field>
              <Field label={isDe ? "Notiz (optional)" : "Notitie (optioneel)"} htmlFor="v-note">
                <Input id="v-note" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => { setDraft(null); setEditingId(null); }}>
                {isDe ? "Abbrechen" : "Annuleren"}
              </Button>
              <Button type="submit" variant="accent" size="sm" loading={saving} icon={<Plus className="size-4" aria-hidden />}>
                {editingId
                  ? isDe ? "Änderungen speichern" : "Wijzigingen opslaan"
                  : isDe ? "Speichern & APK erinnern" : "Opslaan & APK-herinnering"}
              </Button>
            </div>
          </form>
        )}
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">{isDe ? "Gespeicherte Fahrzeuge" : "Opgeslagen voertuigen"}</h2>
          <Link href="/agenda" className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline">
            <Bell className="size-3.5" aria-hidden />
            {isDe ? "Agenda öffnen" : "Agenda openen"}
          </Link>
        </div>

        {loading ? (
          <p className="text-sm text-mute">{isDe ? "Wird geladen…" : "Laden…"}</p>
        ) : vehicles.length === 0 ? (
          <p className="text-sm text-mute">
            {isDe ? "Noch keine Fahrzeuge gespeichert. Frage oben ein Kennzeichen ab." : "Nog geen voertuigen opgeslagen. Zoek hierboven een kenteken op."}
          </p>
        ) : (
          <ul className="space-y-3">
            {vehicles.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-ink">
                    {v.kenteken} {v.merk || v.handelsbenaming ? `· ${[v.merk, v.handelsbenaming].filter(Boolean).join(" ")}` : ""}
                  </p>
                  <p className="text-xs text-mute">
                    {v.apkVervaldatum ? `APK: ${v.apkVervaldatum}` : isDe ? "APK nicht hinterlegt" : "APK niet ingevuld"}
                    {v.remindDays ? ` · ${isDe ? `Erinnerung ${v.remindDays} T. vorher` : `Herinnering ${v.remindDays} d. vooraf`}` : ""}
                    {v.finLast4 ? ` · FIN ••••${v.finLast4}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(formatVehicleSummary(v)).catch(() => undefined);
                      setCopiedId(v.id);
                      setTimeout(() => setCopiedId(null), 1800);
                    }}
                  >
                    {copiedId === v.id ? <Check className="size-3.5 text-emerald-700" aria-hidden /> : null}
                    {isDe ? "Für Brief kopieren" : "Kopieer voor brief"}
                  </Button>
                  <button
                    type="button"
                    aria-label={isDe ? "Fahrzeug bearbeiten" : "Voertuig bewerken"}
                    onClick={() => {
                      setEditingId(v.id);
                      setDraft({
                        kenteken: v.kenteken,
                        merk: v.merk,
                        handelsbenaming: v.handelsbenaming,
                        voertuigsoort: v.voertuigsoort,
                        eersteToelating: v.eersteToelating,
                        apkVervaldatum: v.apkVervaldatum,
                        finLast4: v.finLast4,
                        note: v.note,
                      });
                      setRemindDays(v.remindDays ?? 14);
                    }}
                    className="grid size-9 place-items-center rounded-full border border-line bg-white text-mute transition hover:border-ink hover:text-ink"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={isDe ? "Fahrzeug löschen" : "Voertuig verwijderen"}
                    onClick={() => void removeVehicle(v.id)}
                    className="grid size-9 place-items-center rounded-full border border-line bg-white text-mute transition hover:border-rose-300 hover:text-rose-700"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
