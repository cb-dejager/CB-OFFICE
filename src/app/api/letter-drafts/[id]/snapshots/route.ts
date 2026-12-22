import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { uploadedLetterDrafts, uploadedLetterSnapshots } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { UUID_RE } from "@/lib/validation";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const schema = z.object({ revision: z.number().int().min(1).max(2_147_483_646), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
type Context = { params: Promise<{ id: string }> };

/** Historical source snapshots are not print artifacts or fulfilment approvals. */
export async function GET(_req: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const [draft] = await db.select({ id: uploadedLetterDrafts.id }).from(uploadedLetterDrafts)
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).limit(1);
  if (!draft) return apiError("not_found", 404);
  const items = await db.select().from(uploadedLetterSnapshots).where(eq(uploadedLetterSnapshots.draftId, id)).orderBy(desc(uploadedLetterSnapshots.createdAt));
  return Response.json({ items }, { headers });
}

export async function POST(req: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const input = schema.safeParse(body.value);
  if (!input.success) return apiError("invalid_input", 422);
  const result = await db.transaction(async (tx) => {
    // The draft row lock also serialises address edits, source reviews and quota checks.
    const [draft] = await tx.select().from(uploadedLetterDrafts).where(and(
      eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id),
    )).for("update");
    if (!draft) return { error: "not_found" as const, status: 404 };
    if (draft.revision !== input.data.revision || draft.sha256 !== input.data.sha256 ||
        draft.sourceReviewedRevision !== draft.revision || draft.sourceReviewedSha256 !== draft.sha256 || !draft.sourceReviewedAt ||
        !draft.senderAddress.trim() || !draft.recipientAddress.trim()) return { error: "review_not_current" as const, status: 409 };
    let sourceBytes: Buffer;
    try { sourceBytes = decryptDocumentBytes(draft.pdfData); }
    catch (error) { const failure = documentReadFailure(error); return { error: failure.code, status: failure.status }; }
    if (sourceBytes.byteLength !== draft.pdfSize || createHash("sha256").update(sourceBytes).digest("hex") !== draft.sha256) return { error: "source_integrity_error" as const, status: 409 };
    const existing = await tx.select().from(uploadedLetterSnapshots).where(eq(uploadedLetterSnapshots.draftId, id)).limit(5);
    const same = existing.find((snapshot) => snapshot.revision === draft.revision);
    if (same) return { item: same, created: false };
    if (existing.length >= 5) return { error: "snapshot_limit" as const, status: 409 };
    const [item] = await tx.insert(uploadedLetterSnapshots).values({
      draftId: id, revision: draft.revision, sourceSha256: draft.sha256,
      senderAddress: draft.senderAddress, recipientAddress: draft.recipientAddress,
      sourceReviewedAt: draft.sourceReviewedAt,
    }).returning();
    return { item, created: true };
  });
  if (result.error) return apiError(result.error, result.status);
  return Response.json(result.item, { status: result.created ? 201 : 200, headers });
}
