"use client";

import { useEffect, useState } from "react";
import { Car } from "lucide-react";
import { useI18n } from "@/i18n/provider";

interface SavedVehicleOption {
  id: string;
  kenteken: string;
  merk: string;
  handelsbenaming: string;
  finLast4: string | null;
}

/**
 * Compact saved-vehicle picker for the letter generator. Fetches saved RDW
 * vehicles silently; renders nothing for guests or accounts without vehicles.
 */
export function RdwVehicleAutofill({
  disabled = false,
  onInsert,
}: {
  disabled?: boolean;
  onInsert: (line: string) => void;
}) {
  const { locale } = useI18n();
  const de = locale === "de";
  const [vehicles, setVehicles] = useState<SavedVehicleOption[]>([]);
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/rdw/vehicles", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vehicles?: SavedVehicleOption[] } | null) => {
        if (!active || !data?.vehicles?.length) return;
        setVehicles(data.vehicles);
        setSelectedId(data.vehicles[0].id);
      })
      .catch(() => {
        // Silent fallback: guests or offline sessions simply don't see the picker.
      });
    return () => {
      active = false;
    };
  }, []);

  if (vehicles.length === 0) return null;

  function handleInsert() {
    const vehicle = vehicles.find((v) => v.id === selectedId);
    if (!vehicle) return;
    const model = [vehicle.merk, vehicle.handelsbenaming].filter(Boolean).join(" ").trim();
    const parts = [
      `${de ? "Kennzeichen" : "Kenteken"} ${vehicle.kenteken}`,
      model ? `(${model})` : "",
      vehicle.finLast4 ? `${de ? "FIN" : "VIN"} …${vehicle.finLast4}` : "",
    ].filter(Boolean);
    onInsert(parts.join(" "));
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-xs">
      <span className="inline-flex items-center gap-1.5 font-semibold text-ink-2">
        <Car className="size-3.5 text-accent" aria-hidden="true" />
        {de ? "Fahrzeugdaten einfügen" : "Voertuiggegevens invoegen"}
      </span>
      <select
        aria-label={de ? "Gespeichertes Fahrzeug auswählen" : "Opgeslagen voertuig kiezen"}
        value={selectedId}
        disabled={disabled}
        onChange={(e) => setSelectedId(e.target.value)}
        className="h-8 min-w-[160px] flex-1 rounded-lg border border-line-strong bg-white px-2.5 text-xs text-ink outline-none focus:border-accent"
      >
        {vehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.kenteken}
            {v.merk ? ` — ${v.merk}` : ""}
            {v.handelsbenaming ? ` ${v.handelsbenaming}` : ""}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={disabled}
        onClick={handleInsert}
        className="h-8 rounded-full border border-line-strong bg-white px-3 text-xs font-semibold text-ink transition hover:border-ink disabled:opacity-50"
      >
        {de ? "In Betreff/Ref." : "In referentie"}
      </button>
    </div>
  );
}
