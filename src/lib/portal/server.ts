import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { deadlines, portalApplications, portalAppointments, portalCases, portalDocuments, portalEvents, portalMessages } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { portalEnabled } from "./flag";
import type { PortalSnapshot } from "./model";
import type { SessionUser } from "@/lib/types";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function privateJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** Defence in depth next to partitioned cookies: no cross-site state changes. */
export function crossSite(req: Request): boolean {
  return req.method !== "GET" && req.headers.get("sec-fetch-site") === "cross-site";
}

/** Common gate for every customer route: release flag, session, origin and write limit. */
export async function portalUser(req: Request): Promise<{ user: SessionUser; error?: never } | { user?: never; error: Response }> {
  if (!portalEnabled()) return { error: apiError("not_found", 404) };
  if (crossSite(req)) return { error: apiError("forbidden", 403) };
  const user = await getCurrentUser();
  if (!user) return { error: apiError("unauthorized", 401) };
  if (req.method !== "GET") {
    const limit = rateLimit(`portal:${user.id}`, 300, 3_600_000);
    if (!limit.allowed) return { error: rateLimitedResponse(limit, "too_many_requests") };
  }
  return { user };
}

export function newReference(): string {
  // No ambiguous characters; uniqueness is enforced by the database.
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  return `CB-${[...randomBytes(8)].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
}

export async function ownedCase(userId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select().from(portalCases).where(and(eq(portalCases.id, id), eq(portalCases.userId, userId))).limit(1);
  return row ?? null;
}

export async function ownedApplication(userId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select().from(portalApplications).where(and(eq(portalApplications.id, id), eq(portalApplications.userId, userId))).limit(1);
  return row ?? null;
}

export const documentColumns = {
  id: portalDocuments.id,
  caseId: portalDocuments.caseId,
  applicationId: portalDocuments.applicationId,
  filename: portalDocuments.filename,
  mimeType: portalDocuments.mimeType,
  size: portalDocuments.size,
  locked: sql<boolean>`${portalDocuments.lockedAt} IS NOT NULL`,
  createdAt: portalDocuments.createdAt,
};

export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Everything the signed-in user may see. Dates serialise to ISO strings in JSON. */
export async function loadSnapshot(user: SessionUser): Promise<PortalSnapshot> {
  const [cases, applications, events, messages, documents, deadlineRows, appointments] = await Promise.all([
    db.select().from(portalCases).where(eq(portalCases.userId, user.id)).orderBy(desc(portalCases.updatedAt)).limit(200),
    db.select().from(portalApplications).where(eq(portalApplications.userId, user.id)).orderBy(desc(portalApplications.updatedAt)).limit(200),
    db.select().from(portalEvents).where(eq(portalEvents.userId, user.id)).orderBy(asc(portalEvents.createdAt)).limit(2000),
    db.select().from(portalMessages).where(eq(portalMessages.userId, user.id)).orderBy(desc(portalMessages.createdAt)).limit(300),
    db.select(documentColumns).from(portalDocuments).where(eq(portalDocuments.userId, user.id)).orderBy(desc(portalDocuments.createdAt)),
    db.select({ id: deadlines.id, title: deadlines.title, dueOn: deadlines.dueOn, completedAt: deadlines.completedAt })
      .from(deadlines).where(eq(deadlines.userId, user.id)).orderBy(asc(deadlines.dueOn)).limit(200),
    db.select().from(portalAppointments).where(eq(portalAppointments.userId, user.id)).orderBy(asc(portalAppointments.preferredDate)).limit(100),
  ]);
  return JSON.parse(JSON.stringify({
    user: { name: user.name, email: user.email },
    today: berlinToday(),
    cases,
    applications,
    events,
    messages,
    documents,
    deadlines: deadlineRows.map(({ completedAt, ...row }) => ({ ...row, completed: completedAt !== null })),
    appointments,
  })) as PortalSnapshot;
}
