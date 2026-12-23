/**
 * Domain rules of the portal, free of I/O. Forms, API, staff queue and Braini all
 * read these definitions, so they cannot disagree about status or missing data.
 */

export type PortalApplicationType = "schreiben" | "unterlagen" | "gespraech" | "frage";
export type PortalApplicationStatus = "draft" | "submitted" | "in_review" | "needs_info" | "completed" | "withdrawn";
export type PortalActor = "user" | "staff";
export type Tone = "neutral" | "info" | "ok" | "warn" | "danger";

export const DISCLAIMER =
  "CollaBrains ist ein unabhängiger privater Dienstleister und keine Behörde. Eine Anfrage hier wird nicht automatisch an eine Behörde weitergeleitet.";

/** There is deliberately no "approved" status: CollaBrains cannot approve anything. */
export const STATUS: Record<PortalApplicationStatus, { label: string; tone: Tone; meaning: string }> = {
  draft: { label: "Entwurf – nicht gesendet", tone: "neutral", meaning: "Nur Sie sehen diesen Entwurf. Er wurde noch nicht an CollaBrains gesendet." },
  submitted: { label: "Bei CollaBrains eingegangen", tone: "info", meaning: "CollaBrains hat Ihre Anfrage erhalten. Die Bearbeitung hat noch nicht begonnen." },
  in_review: { label: "In Bearbeitung", tone: "info", meaning: "Eine Mitarbeiterin oder ein Mitarbeiter von CollaBrains bearbeitet Ihre Anfrage." },
  needs_info: { label: "Ihre Angaben fehlen", tone: "warn", meaning: "CollaBrains wartet auf Angaben oder Unterlagen von Ihnen." },
  completed: { label: "Bearbeitung abgeschlossen", tone: "ok", meaning: "CollaBrains hat die Bearbeitung beendet. Das ist keine Entscheidung einer Behörde." },
  withdrawn: { label: "Zurückgezogen", tone: "neutral", meaning: "Sie haben diese Anfrage zurückgezogen." },
};

const TRANSITIONS: Record<PortalActor, Partial<Record<PortalApplicationStatus, PortalApplicationStatus[]>>> = {
  user: {
    draft: ["submitted"],
    submitted: ["withdrawn"],
    in_review: ["withdrawn"],
    needs_info: ["submitted", "withdrawn"],
  },
  staff: {
    submitted: ["in_review"],
    in_review: ["needs_info", "completed"],
    needs_info: ["in_review"],
  },
};

export function canTransition(actor: PortalActor, from: PortalApplicationStatus, to: PortalApplicationStatus): boolean {
  return TRANSITIONS[actor][from]?.includes(to) ?? false;
}

export function staffTargets(from: PortalApplicationStatus): PortalApplicationStatus[] {
  return TRANSITIONS.staff[from] ?? [];
}

/** Staff must explain these steps to the customer. */
export const NOTE_REQUIRED: readonly PortalApplicationStatus[] = ["needs_info", "completed"];

export const isEditable = (status: PortalApplicationStatus) => status === "draft" || status === "needs_info";

export type PortalField = {
  name: string;
  label: string;
  kind: "text" | "textarea" | "date" | "tel" | "select";
  required: boolean;
  hint?: string;
  options?: string[];
  max: number;
};

export const APPLICATION_TYPES: Record<PortalApplicationType, { title: string; summary: string; documentRequired: boolean; fields: PortalField[] }> = {
  schreiben: {
    title: "Hilfe bei einem Schreiben",
    summary: "Sie haben Post bekommen und möchten Unterstützung beim Antworten.",
    documentRequired: true,
    fields: [
      { name: "absender", label: "Von wem ist das Schreiben?", kind: "text", required: true, max: 200 },
      { name: "datum", label: "Datum des Schreibens", kind: "date", required: true, max: 10 },
      { name: "frist", label: "Im Schreiben genannte Frist", kind: "date", required: false, max: 10, hint: "Nur wenn ein Datum genannt ist. CollaBrains berechnet keine gesetzlichen Fristen." },
      { name: "anliegen", label: "Was möchten Sie erreichen?", kind: "textarea", required: true, max: 3000 },
    ],
  },
  unterlagen: {
    title: "Unterlagen prüfen lassen",
    summary: "Wir sehen nach, ob Ihre Unterlagen vollständig und lesbar sind.",
    documentRequired: true,
    fields: [
      { name: "zweck", label: "Wofür brauchen Sie die Unterlagen?", kind: "text", required: true, max: 200 },
      { name: "hinweise", label: "Hinweise für uns", kind: "textarea", required: false, max: 3000 },
    ],
  },
  gespraech: {
    title: "Rückruf anfordern",
    summary: "Eine Person von CollaBrains soll Sie zurückrufen.",
    documentRequired: false,
    fields: [
      { name: "thema", label: "Worum geht es?", kind: "text", required: true, max: 200 },
      { name: "telefon", label: "Telefonnummer", kind: "tel", required: true, max: 40 },
      { name: "erreichbar", label: "Wann erreichen wir Sie am besten?", kind: "select", required: false, max: 20, options: ["Vormittag", "Nachmittag"] },
    ],
  },
  frage: {
    title: "Allgemeine Anfrage",
    summary: "Für alles, was in keine andere Kategorie passt.",
    documentRequired: false,
    fields: [
      { name: "betreff", label: "Betreff", kind: "text", required: true, max: 160 },
      { name: "frage", label: "Ihre Anfrage", kind: "textarea", required: true, max: 3000 },
    ],
  },
};

export const isApplicationType = (value: string): value is PortalApplicationType => Object.hasOwn(APPLICATION_TYPES, value);

export function isValidDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Keeps only known fields, trimmed and bounded. */
export function cleanData(type: PortalApplicationType, input: Record<string, unknown>): Record<string, string> {
  const data: Record<string, string> = {};
  for (const field of APPLICATION_TYPES[type].fields) {
    const value = input[field.name];
    if (typeof value === "string" && value.trim()) data[field.name] = value.trim().slice(0, field.max);
  }
  return data;
}

/** Format errors of filled-in values; empty values are reported by missingItems. */
export function fieldErrors(type: PortalApplicationType, data: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of APPLICATION_TYPES[type].fields) {
    const value = data[field.name];
    if (!value) continue;
    if (field.kind === "date" && !isValidDay(value)) errors[field.name] = `${field.label}: Bitte geben Sie ein gültiges Datum ein.`;
    if (field.kind === "tel" && !/^\+?[\d\s()/-]{6,}$/.test(value)) errors[field.name] = `${field.label}: Bitte prüfen Sie die Telefonnummer.`;
    if (field.kind === "select" && !field.options?.includes(value)) errors[field.name] = `${field.label}: Bitte wählen Sie eine Option.`;
  }
  return errors;
}

export type MissingItem = { field: string; label: string };

export function missingItems(type: PortalApplicationType, data: Record<string, string>, documentCount: number): MissingItem[] {
  const definition = APPLICATION_TYPES[type];
  const missing: MissingItem[] = definition.fields
    .filter((field) => field.required && !data[field.name]?.trim())
    .map((field) => ({ field: field.name, label: field.label }));
  if (definition.documentRequired && documentCount === 0) missing.push({ field: "dokument", label: "Mindestens ein Dokument (PDF, JPG oder PNG)" });
  return missing;
}

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_USER = 100;

/** Type by content, never by the browser-supplied name or MIME type. */
export function sniffDocument(bytes: Uint8Array): "application/pdf" | "image/png" | "image/jpeg" | null {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  return null;
}

export function formatDay(value: string): string {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

export function formatDateTime(value: string): string {
  return `${new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(value))} Uhr`;
}

/* DTOs returned by /api/portal/snapshot */
export type CaseDto = { id: string; reference: string; title: string; description: string; status: "open" | "closed"; createdAt: string; updatedAt: string };
export type ApplicationDto = { id: string; caseId: string; type: PortalApplicationType; status: PortalApplicationStatus; data: Record<string, string>; revision: number; submittedAt: string | null; createdAt: string; updatedAt: string };
export type EventDto = { id: string; applicationId: string; actor: PortalActor; fromStatus: PortalApplicationStatus | null; toStatus: PortalApplicationStatus; note: string; snapshot: { data: Record<string, string>; documents: { filename: string; sha256: string }[] } | null; createdAt: string };
export type MessageDto = { id: string; caseId: string | null; sender: PortalActor; subject: string; body: string; readAt: string | null; createdAt: string };
export type DocumentDto = { id: string; caseId: string; applicationId: string | null; filename: string; mimeType: string; size: number; locked: boolean; createdAt: string };
export type DeadlineDto = { id: string; title: string; dueOn: string; completed: boolean };
export type AppointmentDto = { id: string; topic: string; preferredDate: string; slot: "vormittag" | "nachmittag"; channel: "telefon" | "video"; status: "requested" | "confirmed" | "cancelled"; confirmedFor: string | null };
export type PortalSnapshot = {
  user: { name: string; email: string };
  today: string;
  cases: CaseDto[];
  applications: ApplicationDto[];
  events: EventDto[];
  messages: MessageDto[];
  documents: DocumentDto[];
  deadlines: DeadlineDto[];
  appointments: AppointmentDto[];
};
