import { COMPANY_LEGAL } from "@/config/company";

export interface NextPickupInfo {
  /** ISO date YYYY-MM-DD in Europe/Berlin. */
  dateIso: string;
  /** True when the pickup happens later today. */
  isToday: boolean;
  /** True when the pickup happens tomorrow. */
  isTomorrow: boolean;
  /** Cutoff hour in Berlin local time (e.g. 10 -> 10:00). */
  hour: number;
  /** Localized human-readable label (no hype, concrete facts). */
  label: { de: string; nl: string; en: string };
}

function getBerlinParts(date: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: COMPANY_LEGAL.pickupTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === "24" ? "0" : parts.hour),
    weekday: parts.weekday ?? "Mon",
    iso: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

function isWeekend(weekday: string): boolean {
  return weekday === "Sat" || weekday === "Sun";
}

function formatDayShort(dateIso: string, locale: "de-DE" | "nl-NL" | "en-GB"): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(utc);
}

/**
 * Calculates the next business-day domestic pickup in Germany (Europe/Berlin).
 * Used on upload and checkout screens so delivery timing feels concrete.
 */
export function getNextPickupMoment(now: Date = new Date()): NextPickupInfo {
  const cutoff = COMPANY_LEGAL.pickupCutoffHourBerlin;
  const hh = `${String(cutoff).padStart(2, "0")}:00`;
  const today = getBerlinParts(now);

  let daysAhead = 0;
  if (isWeekend(today.weekday) || today.hour >= cutoff) {
    daysAhead = 1;
  }

  let candidate = new Date(now.getTime() + daysAhead * 86_400_000);
  let parts = getBerlinParts(candidate);
  while (isWeekend(parts.weekday) && daysAhead < 5) {
    daysAhead += 1;
    candidate = new Date(now.getTime() + daysAhead * 86_400_000);
    parts = getBerlinParts(candidate);
  }

  const isToday = daysAhead === 0;
  const isTomorrow = daysAhead === 1;

  const deDate = isToday ? "heute" : isTomorrow ? "morgen" : formatDayShort(parts.iso, "de-DE");
  const nlDate = isToday ? "vandaag" : isTomorrow ? "morgen" : formatDayShort(parts.iso, "nl-NL");
  const enDate = isToday ? "today" : isTomorrow ? "tomorrow" : formatDayShort(parts.iso, "en-GB");

  return {
    dateIso: parts.iso,
    isToday,
    isTomorrow,
    hour: cutoff,
    label: {
      de: `Nächste Abholung: ${deDate} ${hh} Uhr (DE)`,
      nl: `Volgende ophaling: ${nlDate} ${hh} uur (DE)`,
      en: `Next pickup: ${enDate} ${hh} CET/CEST (DE)`,
    },
  };
}
