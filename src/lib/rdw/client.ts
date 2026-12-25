/**
 * Minimal, privacy-by-design RDW Open Data client (opendata.rdw.nl).
 * Queries only public vehicle registration fields strictly needed for the app
 * and APK reminders. Never logs licence plates or VINs to server stdout.
 */

const RDW_ENDPOINT = "https://opendata.rdw.nl/resource/m9d7-ebf2.json";
const TIMEOUT_MS = 8_000;
export const VEHICLE_NOTE_PREFIX = "RDW_VEHICLE_V1:";

export interface RdwVehicleRecord {
  kenteken: string;
  merk: string;
  handelsbenaming: string;
  voertuigsoort: string;
  eersteToelating: string | null;
  apkVervaldatum: string | null; // YYYY-MM-DD
  finLast4: string | null;
  note: string;
}

/** Normalizes Dutch licence plates to uppercase alphanumeric (e.g. "ab-12-cd" -> "AB12CD"). */
export function normalizeKenteken(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidDutchKenteken(input: string): boolean {
  const plate = normalizeKenteken(input);
  return plate.length >= 4 && plate.length <= 8 && /[A-Z]/.test(plate) && /[0-9]/.test(plate);
}

/** Normalizes a 17-character ISO 3779 FIN/VIN (excluding I, O, Q). */
export function normalizeFin(input: string): string {
  return input.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "");
}

export function isValidFin(input: string): boolean {
  const fin = normalizeFin(input);
  return fin.length === 17;
}

function parseRdwDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  const y = digits.slice(0, 4);
  const m = digits.slice(4, 6);
  const d = digits.slice(6, 8);
  const numM = Number(m);
  const numD = Number(d);
  if (numM < 1 || numM > 12 || numD < 1 || numD > 31) return null;
  return `${y}-${m}-${d}`;
}

export type RdwLookupResult =
  | { ok: true; source: "rdw_open_data"; vehicle: RdwVehicleRecord }
  | {
      ok: false;
      code:
        | "invalid_kenteken"
        | "fin_manual_only"
        | "invalid_fin"
        | "not_found"
        | "upstream_unavailable"
        | "timeout";
    };

export async function lookupRdwVehicle(
  query: { kenteken?: string; fin?: string },
  fetcher: typeof fetch = fetch,
): Promise<RdwLookupResult> {
  if (query.fin && !query.kenteken) {
    if (!isValidFin(query.fin)) return { ok: false, code: "invalid_fin" };
    // RDW Open Data indexes publicly by licence plate (kenteken), not FIN/VIN.
    return { ok: false, code: "fin_manual_only" };
  }

  const plate = normalizeKenteken(query.kenteken ?? "");
  if (!isValidDutchKenteken(plate)) {
    return { ok: false, code: "invalid_kenteken" };
  }

  const url = `${RDW_ENDPOINT}?kenteken=${encodeURIComponent(plate)}`;
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { ok: false, code: name === "TimeoutError" || name === "AbortError" ? "timeout" : "upstream_unavailable" };
  }

  if (!response.ok) return { ok: false, code: "upstream_unavailable" };

  let rows: unknown;
  try {
    rows = await response.json();
  } catch {
    return { ok: false, code: "upstream_unavailable" };
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, code: "not_found" };
  }
  const row = rows[0] as Record<string, unknown>;
  const finClean = query.fin && isValidFin(query.fin) ? normalizeFin(query.fin) : null;
  return {
    ok: true,
    source: "rdw_open_data",
    vehicle: {
      kenteken: plate,
      merk: typeof row.merk === "string" ? row.merk.trim().slice(0, 80) : "",
      handelsbenaming: typeof row.handelsbenaming === "string" ? row.handelsbenaming.trim().slice(0, 120) : "",
      voertuigsoort: typeof row.voertuigsoort === "string" ? row.voertuigsoort.trim().slice(0, 80) : "",
      eersteToelating: parseRdwDate(row.datum_eerste_toelating),
      apkVervaldatum: parseRdwDate(row.vervaldatum_apk),
      finLast4: finClean ? finClean.slice(-4) : null,
      note: "",
    },
  };
}

/** Encodes a minimal vehicle record into a `deadlines.note` string (zero schema migration needed). */
export function encodeVehicleNote(vehicle: RdwVehicleRecord): string {
  const minimal: RdwVehicleRecord = {
    kenteken: normalizeKenteken(vehicle.kenteken).slice(0, 12),
    merk: vehicle.merk.trim().slice(0, 80),
    handelsbenaming: vehicle.handelsbenaming.trim().slice(0, 120),
    voertuigsoort: vehicle.voertuigsoort.trim().slice(0, 80),
    eersteToelating: vehicle.eersteToelating,
    apkVervaldatum: vehicle.apkVervaldatum,
    finLast4: vehicle.finLast4 ? vehicle.finLast4.replace(/[^A-Z0-9]/g, "").slice(-4) : null,
    note: vehicle.note.trim().slice(0, 300),
  };
  return `${VEHICLE_NOTE_PREFIX}${JSON.stringify(minimal)}`;
}

export function decodeVehicleNote(note: string): RdwVehicleRecord | null {
  if (!note.startsWith(VEHICLE_NOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(note.slice(VEHICLE_NOTE_PREFIX.length)) as Partial<RdwVehicleRecord>;
    if (!parsed || typeof parsed.kenteken !== "string") return null;
    return {
      kenteken: parsed.kenteken,
      merk: typeof parsed.merk === "string" ? parsed.merk : "",
      handelsbenaming: typeof parsed.handelsbenaming === "string" ? parsed.handelsbenaming : "",
      voertuigsoort: typeof parsed.voertuigsoort === "string" ? parsed.voertuigsoort : "",
      eersteToelating: typeof parsed.eersteToelating === "string" ? parsed.eersteToelating : null,
      apkVervaldatum: typeof parsed.apkVervaldatum === "string" ? parsed.apkVervaldatum : null,
      finLast4: typeof parsed.finLast4 === "string" ? parsed.finLast4 : null,
      note: typeof parsed.note === "string" ? parsed.note : "",
    };
  } catch {
    return null;
  }
}

export function formatVehicleSummary(v: RdwVehicleRecord): string {
  const parts = [v.kenteken, [v.merk, v.handelsbenaming].filter(Boolean).join(" ")].filter(Boolean);
  if (v.apkVervaldatum) parts.push(`APK: ${v.apkVervaldatum}`);
  return parts.join(" · ");
}
