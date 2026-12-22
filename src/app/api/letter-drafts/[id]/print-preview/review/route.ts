import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { uploadedLetterDrafts, uploadedLetterPreviews, uploadedLetterSnapshots } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { rateLimit } from "@/lib/rate-limit";
import { UUID_RE } from "@/lib/validation";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const schema = z.object({ previewId: z.string().regex(UUID_RE), snapshotId: z.string().regex(UUID_RE), revision: z.number().int().min(1).max(2_147_483_646), sha256: z.string().regex(/^[a-f0-9]{64}$/), acknowledged: z.literal(true) }).strict();
const hash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** User-reported review of an experimental preview, never a print approval or order. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  if (!rateLimit(`preview-review:${user.id}`, 30, 60 * 60 * 1000).allowed) return apiError("too_many_requests", 429);
  const expected = parsed.data;
  const result = await db.transaction(async (tx) => {
    // Address edits and preview regeneration also lock the draft first.
    const [draft] = await tx.select().from(uploadedLetterDrafts).where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).for("update");
    if (!draft) return { error: "not_found" as const, status: 404 };
    const [preview] = await tx.select().from(uploadedLetterPreviews).where(and(eq(uploadedLetterPreviews.id, expected.previewId), eq(uploadedLetterPreviews.draftId, id))).for("update");
    const [snapshot] = await tx.select().from(uploadedLetterSnapshots).where(and(eq(uploadedLetterSnapshots.id, expected.snapshotId), eq(uploadedLetterSnapshots.draftId, id))).limit(1);
    if (!preview || !snapshot) return { error: "review_not_current" as const, status: 409 };
    let sourceBytes: Buffer;
    let previewBytes: Buffer;
    try { sourceBytes = decryptDocumentBytes(draft.pdfData); }
    catch (error) {
      const failure = documentReadFailure(error, "source");
      return { error: failure.code, status: failure.status };
    }
    try { previewBytes = decryptDocumentBytes(preview.pdfData); }
    catch (error) {
      const failure = documentReadFailure(error, "preview");
      return { error: failure.code, status: failure.status };
    }
    if (draft.revision !== expected.revision || preview.revision !== expected.revision || preview.snapshotId !== snapshot.id || snapshot.revision !== expected.revision || preview.sha256 !== expected.sha256 || draft.sourceReviewedRevision !== draft.revision || !draft.sourceReviewedAt || draft.sourceReviewedSha256 !== draft.sha256 || snapshot.sourceSha256 !== draft.sha256 || snapshot.senderAddress !== draft.senderAddress || snapshot.recipientAddress !== draft.recipientAddress || draft.pdfSize !== sourceBytes.byteLength || preview.pdfSize !== previewBytes.byteLength || preview.pageCount !== draft.pageCount + 1 || hash(sourceBytes) !== draft.sha256 || hash(previewBytes) !== preview.sha256) return { error: "review_not_current" as const, status: 409 };
    if (preview.reviewAcknowledgedAt) return { acknowledgedAt: preview.reviewAcknowledgedAt };
    const [updated] = await tx.update(uploadedLetterPreviews).set({ reviewAcknowledgedAt: new Date() }).where(eq(uploadedLetterPreviews.id, preview.id)).returning({ acknowledgedAt: uploadedLetterPreviews.reviewAcknowledgedAt });
    return { acknowledgedAt: updated!.acknowledgedAt };
  });
  if (result.error) return apiError(result.error, result.status);
  return Response.json({ acknowledgedAt: result.acknowledgedAt }, { headers: { "Cache-Control": "private, no-store" } });
}
