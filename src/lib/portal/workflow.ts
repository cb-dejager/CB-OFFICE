import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { portalApplications, portalCases, portalDocuments, portalEvents } from "@/db/schema";
import { canTransition, fieldErrors, missingItems, NOTE_REQUIRED, type PortalActor, type PortalApplicationStatus } from "./model";

export type TransitionResult = "ok" | "not_found" | "invalid_transition" | "conflict" | "incomplete" | "note_required";

/**
 * The only way a status changes: row lock, rule check, update and history entry in
 * one transaction. A repeated or concurrent submit therefore yields a single entry.
 */
export async function transition(input: {
  actor: PortalActor;
  applicationId: string;
  to: PortalApplicationStatus;
  userId?: string;
  revision?: number;
  note?: string;
}): Promise<TransitionResult> {
  const note = input.note?.trim().slice(0, 2000) ?? "";
  return db.transaction(async (tx) => {
    const owner = input.userId ? eq(portalApplications.userId, input.userId) : undefined;
    const [row] = await tx.select().from(portalApplications).where(and(eq(portalApplications.id, input.applicationId), owner)).for("update").limit(1);
    if (!row) return "not_found";
    if (input.revision !== undefined && input.revision !== row.revision) return "conflict";
    if (!canTransition(input.actor, row.status, input.to)) return "invalid_transition";
    if (input.actor === "staff" && NOTE_REQUIRED.includes(input.to) && !note) return "note_required";

    const now = new Date();
    let snapshot: typeof portalEvents.$inferInsert.snapshot = null;
    if (input.to === "submitted") {
      const documents = await tx.select({ filename: portalDocuments.filename, sha256: portalDocuments.sha256 }).from(portalDocuments).where(eq(portalDocuments.applicationId, row.id));
      if (missingItems(row.type, row.data, documents.length).length || Object.keys(fieldErrors(row.type, row.data)).length) return "incomplete";
      snapshot = { data: row.data, documents };
      await tx.update(portalDocuments).set({ lockedAt: now }).where(and(eq(portalDocuments.applicationId, row.id), isNull(portalDocuments.lockedAt)));
    }
    await tx.update(portalApplications).set({
      status: input.to,
      revision: row.revision + 1,
      updatedAt: now,
      ...(input.to === "submitted" ? { submittedAt: now } : {}),
    }).where(eq(portalApplications.id, row.id));
    await tx.insert(portalEvents).values({ userId: row.userId, applicationId: row.id, actor: input.actor, fromStatus: row.status, toStatus: input.to, note, snapshot });
    await tx.update(portalCases).set({ updatedAt: now }).where(eq(portalCases.id, row.caseId));
    return "ok";
  });
}
