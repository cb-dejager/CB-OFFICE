import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { uploadedLetterDrafts, uploadedLetterPreviews } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/validation";
import { updateDraftAddressSchema } from "@/lib/postal/draft-address";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const [row] = await db.select({ data: uploadedLetterDrafts.pdfData, sha256: uploadedLetterDrafts.sha256, pdfSize: uploadedLetterDrafts.pdfSize }).from(uploadedLetterDrafts)
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).limit(1);
  if (!row) return apiError("not_found", 404);
  let bytes: Buffer;
  try { bytes = decryptDocumentBytes(row.data); }
  catch (error) { const failure = documentReadFailure(error); return apiError(failure.code, failure.status); }
  if (bytes.length !== row.pdfSize || createHash("sha256").update(bytes).digest("hex") !== row.sha256) return apiError("source_integrity_error", 409);
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="brief.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}

/** Compare-and-swap prevents a second tab silently overwriting newer edits. */
export async function PATCH(req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const body = await readBoundedJson(req, 16 * 1024);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = updateDraftAddressSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const { revision, senderAddress, recipientAddress } = parsed.data;
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx.update(uploadedLetterDrafts)
      .set({ senderAddress, recipientAddress, revision: sql`${uploadedLetterDrafts.revision} + 1`, sourceReviewedAt: null, sourceReviewedRevision: null, sourceReviewedSha256: null })
      .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id), eq(uploadedLetterDrafts.revision, revision)))
      .returning({ id: uploadedLetterDrafts.id, senderAddress: uploadedLetterDrafts.senderAddress, recipientAddress: uploadedLetterDrafts.recipientAddress, revision: uploadedLetterDrafts.revision });
    if (row) await tx.delete(uploadedLetterPreviews).where(eq(uploadedLetterPreviews.draftId, id));
    return row;
  });
  if (!updated) {
    const [owned] = await db.select({ id: uploadedLetterDrafts.id }).from(uploadedLetterDrafts)
      .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).limit(1);
    return apiError(owned ? "draft_changed" : "not_found", owned ? 409 : 404);
  }
  return Response.json(updated, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const [deleted] = await db.delete(uploadedLetterDrafts)
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id)))
    .returning({ id: uploadedLetterDrafts.id });
  if (!deleted) return apiError("not_found", 404);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
