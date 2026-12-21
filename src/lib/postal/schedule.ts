import { daysUntil, shiftDay, validDay } from "@/lib/agenda/dates";

/** Dispatch is a civil date in Germany, not a delivery guarantee. */
const berlinDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
});
export const MAX_DISPATCH_DAYS_AHEAD = 14;

export function dispatchDateWindow(now: Date = new Date()): { min: string; max: string } {
  if (Number.isNaN(now.getTime())) throw new RangeError("Invalid current time");
  const min = berlinDay.format(now);
  return { min, max: shiftDay(min, MAX_DISPATCH_DAYS_AHEAD) };
}

export function validDispatchDate(value: string, now: Date = new Date()): boolean {
  if (!validDay(value) || Number.isNaN(now.getTime())) return false;
  const { min } = dispatchDateWindow(now);
  const offset = daysUntil(min, value);
  return offset >= 0 && offset <= MAX_DISPATCH_DAYS_AHEAD;
}
