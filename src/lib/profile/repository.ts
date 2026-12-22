import type { ClientProfileDto, Country, SenderInfo } from "@/lib/types";
import { api } from "@/lib/api-client";

/**
 * Personal profile used in letters. New values are stored server-side as an
 * AES-256-GCM encrypted JSON payload. The localStorage reader exists only to
 * migrate profiles written by older app versions; successful migration removes
 * the old browser copy. The shared demo account is memory-only.
 */
export interface ProfileReference {
  id: string;
  label: string;
  value: string;
}

export interface Profile {
  fullName: string;
  street: string;
  postalCode: string;
  city: string;
  country: Country;
  email: string;
  phone: string;
  birthDate: string;
  references: ProfileReference[];
  /** Optional handwritten signature saved as a transparent PNG data URL. */
  signatureDataUrl?: string | null;
}

export type ProfileStorage = "server" | "memory";

export interface ProfileRepository {
  get(userId: string, email: string): Promise<Profile | null>;
  save(userId: string, email: string, profile: Profile): Promise<ProfileStorage>;
  clear(userId: string, email: string): Promise<void>;
}

const LEGACY_KEY = "postai.profile.v1";
const keyFor = (userId: string) => `postai.profile.v2.${userId}`;
const temporaryProfiles = new Map<string, Profile>();
const inFlightReads = new Map<string, Promise<Profile | null>>();
const DEMO_EMAIL = "demo@postai.app";

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function sanitizeProfile(value: unknown): Profile | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const references = Array.isArray(raw.references)
    ? raw.references
        .filter((ref): ref is Record<string, unknown> => Boolean(ref) && typeof ref === "object")
        .map((ref) => ({
          id: str(ref.id) || crypto.randomUUID(),
          label: str(ref.label),
          value: str(ref.value),
        }))
    : [];

  return {
    fullName: str(raw.fullName),
    street: str(raw.street),
    postalCode: str(raw.postalCode),
    city: str(raw.city),
    country: raw.country === "NL" ? "NL" : "DE",
    email: str(raw.email),
    phone: str(raw.phone),
    birthDate: str(raw.birthDate),
    references,
    signatureDataUrl:
      typeof raw.signatureDataUrl === "string" && raw.signatureDataUrl.startsWith("data:image/png;base64,")
        ? raw.signatureDataUrl
        : null,
  };
}

function matchingLegacyProfile(userId: string, email: string): Profile | null {
  if (typeof window === "undefined") return null;
  try {
    const store = window.localStorage;
    const scoped = store.getItem(keyFor(userId));
    if (scoped) return sanitizeProfile(JSON.parse(scoped));
    const legacy = store.getItem(LEGACY_KEY);
    if (!legacy || !email) return null;
    const profile = sanitizeProfile(JSON.parse(legacy));
    return profile?.email.trim().toLowerCase() === email.trim().toLowerCase() ? profile : null;
  } catch {
    // Sandboxed browser, blocked storage, or malformed legacy value.
    return null;
  }
}

/** Remove only this account's old profile key and an email-matched unscoped key. */
export function clearLegacyProfile(userId: string, email: string): void {
  if (typeof window === "undefined") return;
  try {
    const store = window.localStorage;
    store.removeItem(keyFor(userId));
    const legacy = store.getItem(LEGACY_KEY);
    if (legacy && email) {
      const profile = sanitizeProfile(JSON.parse(legacy));
      if (profile?.email.trim().toLowerCase() === email.trim().toLowerCase()) store.removeItem(LEGACY_KEY);
    }
  } catch {
    // Best effort only; browser storage may be disabled or contain malformed JSON.
  }
}

async function readAndMigrate(userId: string, email: string): Promise<Profile | null> {
  if (email.toLowerCase() === DEMO_EMAIL) {
    const inMemory = temporaryProfiles.get(userId);
    if (inMemory) return inMemory;
    // A shared demo account cannot reliably establish which visitor wrote an old
    // user-scoped browser profile. Purge that unsafe legacy copy; never expose it.
    clearLegacyProfile(userId, email);
    return null;
  }

  const result = await api<{ profile: unknown | null }>("/api/profile");
  const stored = sanitizeProfile(result.profile);
  if (stored) {
    clearLegacyProfile(userId, email);
    return stored;
  }

  const legacy = matchingLegacyProfile(userId, email);
  if (!legacy) return null;
  const migrated = await api<{ profile: unknown }>("/api/profile", { method: "PUT", json: legacy });
  const profile = sanitizeProfile(migrated.profile);
  if (!profile) throw new Error("Could not verify the migrated profile.");
  clearLegacyProfile(userId, email);
  return profile;
}

/** Keep each account read/migration single-flight across profile consumers. */
export const profileRepository: ProfileRepository = {
  async get(userId, email) {
    const active = inFlightReads.get(userId);
    if (active) return active;
    const task = readAndMigrate(userId, email);
    inFlightReads.set(userId, task);
    try {
      return await task;
    } finally {
      inFlightReads.delete(userId);
    }
  },

  async save(userId, email, profile) {
    const sanitized = sanitizeProfile(profile);
    if (!sanitized) throw new Error("Invalid profile.");
    if (email.toLowerCase() === DEMO_EMAIL) {
      // Never place visitor-provided personal details in the shared demo account.
      temporaryProfiles.set(userId, sanitized);
      clearLegacyProfile(userId, email);
      return "memory";
    }
    await api("/api/profile", { method: "PUT", json: sanitized });
    clearLegacyProfile(userId, email);
    return "server";
  },

  async clear(userId, email) {
    temporaryProfiles.delete(userId);
    if (email.toLowerCase() !== DEMO_EMAIL) await api("/api/profile", { method: "DELETE" });
    clearLegacyProfile(userId, email);
  },
};

export const EMPTY_PROFILE: Profile = {
  fullName: "",
  street: "",
  postalCode: "",
  city: "",
  country: "DE",
  email: "",
  phone: "",
  birthDate: "",
  references: [],
};

/** Realistic, synthetic sample shown only in the shared demo workspace. */
export const SAMPLE_PROFILE: Profile = {
  fullName: "Jan de Vries",
  street: "Lindenstraße 14",
  postalCode: "52064",
  city: "Aachen",
  country: "DE",
  email: "jan.devries@example.com",
  phone: "+49 241 555 0148",
  birthDate: "14.03.1984",
  references: [
    { id: "sample-steuer", label: "Steuer-ID", value: "12 345 678 901" },
    { id: "sample-bsn", label: "BSN", value: "123456782" },
    { id: "sample-iban", label: "IBAN", value: "DE89 3704 0044 0532 0130 00" },
    { id: "sample-klant", label: "Klantnummer", value: "KN-483920" },
  ],
};

export const REFERENCE_SUGGESTIONS = [
  "Steuer-ID",
  "BSN",
  "IBAN",
  "Polisnummer",
  "Klantnummer",
  "Zorgverzekeringsnummer",
  "Rentenversicherungsnummer",
];

export function isProfileComplete(profile: Profile): boolean {
  return (
    profile.fullName.trim().length > 1 &&
    profile.street.trim().length > 1 &&
    profile.postalCode.trim().length > 1 &&
    profile.city.trim().length > 1
  );
}

export function clientProfileToProfile(client: ClientProfileDto): Profile {
  return {
    fullName: client.fullName,
    street: client.street,
    postalCode: client.postalCode,
    city: client.city,
    country: client.country,
    email: client.email,
    phone: client.phone,
    birthDate: client.birthDate,
    references: client.references,
    signatureDataUrl: client.signatureDataUrl,
  };
}

export function profileToSender(profile: Profile): SenderInfo {
  return {
    name: profile.fullName.trim(),
    street: profile.street.trim(),
    postalCode: profile.postalCode.trim(),
    city: profile.city.trim(),
    country: profile.country,
    email: profile.email.trim(),
    phone: profile.phone.trim(),
    signatureDataUrl: profile.signatureDataUrl || null,
  };
}
