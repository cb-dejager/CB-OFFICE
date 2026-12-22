import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { uploadedLetterDrafts, uploadedLetterPreviews, uploadedLetterSnapshots } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { CandidatePacketError, createCandidatePacket } from "@/lib/postal/candidate-packet";
import { AddressSheetError } from "@/lib/postal/address-sheet";
import { extractPdfText, PdfImportError } from "@/lib/postal/pdf-text";
import { UUID_RE } from "@/lib/validation";
import { decryptDocumentBytes, documentReadFailure, encryptDocumentBytes } from "@/lib/secure-document";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const schema = z.object({ snapshotId: z.string().regex(UUID_RE), revision: z.number().int().min(1).max(2_147_483_646), sourceSha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const metadata = { id: uploadedLetterPreviews.id, snapshotId: uploadedLetterPreviews.snapshotId, revision: uploadedLetterPreviews.revision, sha256: uploadedLetterPreviews.sha256, pdfSize: uploadedLetterPreviews.pdfSize, pageCount: uploadedLetterPreviews.pageCount, reviewAcknowledgedAt: uploadedLetterPreviews.reviewAcknowledgedAt, createdAt: uploadedLetterPreviews.createdAt };
type Context = { params: Promise<{ id: string }> };

/** An experimental preview only: no print approval, order or payment. */
export async function GET(_req: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const [item] = await db.select(metadata).from(uploadedLetterPreviews)
    .innerJoin(uploadedLetterDrafts, eq(uploadedLetterPreviews.draftId, uploadedLetterDrafts.id))
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id), eq(uploadedLetterPreviews.revision, uploadedLetterDrafts.revision))).limit(1);
  if (!item) return apiError("not_found", 404);
  return Response.json(item, { headers });
}

export async function POST(req: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  if (!rateLimit(`preview-user:${user.id}`, 15, 60 * 60 * 1000).allowed || !rateLimit("preview-global", 30, 60 * 1000).allowed) return apiError("too_many_requests", 429);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const input = schema.safeParse(body.value);
  if (!input.success) return apiError("invalid_input", 422);
  const [found] = await db.select({ draft: uploadedLetterDrafts, snapshot: uploadedLetterSnapshots }).from(uploadedLetterDrafts)
    .innerJoin(uploadedLetterSnapshots, eq(uploadedLetterSnapshots.draftId, uploadedLetterDrafts.id))
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id), eq(uploadedLetterSnapshots.id, input.data.snapshotId))).limit(1);
  if (!found) return apiError("not_found", 404);
  const { draft, snapshot } = found;
  const current = () => draft.revision === input.data.revision && snapshot.revision === draft.revision && draft.sourceReviewedRevision === draft.revision && draft.sourceReviewedSha256 === draft.sha256 && Boolean(draft.sourceReviewedAt) && snapshot.sourceSha256 === draft.sha256 && input.data.sourceSha256 === draft.sha256 && snapshot.senderAddress === draft.senderAddress && snapshot.recipientAddress === draft.recipientAddress;
  if (!current()) return apiError("review_not_current", 409);
  let sourceBytes: Buffer;
  try { sourceBytes = decryptDocumentBytes(draft.pdfData); }
  catch (error) { const failure = documentReadFailure(error); return apiError(failure.code, failure.status); }
  if (sourceBytes.byteLength !== draft.pdfSize || createHash("sha256").update(sourceBytes).digest("hex") !== draft.sha256) return apiError("source_integrity_error", 409);
  let bytes: Uint8Array;
  try {
    const inspection = await extractPdfText(sourceBytes);
    bytes = await createCandidatePacket({ source: new Uint8Array(sourceBytes), expectedPages: draft.pageCount, inspection: inspection.inspection, senderAddress: snapshot.senderAddress, recipientAddress: snapshot.recipientAddress });
    if (bytes.byteLength > 12 * 1024 * 1024) return apiError("preview_too_large", 422);
  } catch (error) {
    if (error instanceof CandidatePacketError || error instanceof AddressSheetError || error instanceof PdfImportError) return apiError("preview_unsupported", 422);
    return apiError("preview_failed", 500);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  let encryptedPreview: Buffer;
  try { encryptedPreview = encryptDocumentBytes(bytes); }
  catch { return apiError("document_encryption_not_configured", 503); }
  const result = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(uploadedLetterDrafts).where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).for("update");
    if (!locked) return { error: "not_found" as const, status: 404 };
    let lockedBytes: Buffer;
    try { lockedBytes = decryptDocumentBytes(locked.pdfData); }
    catch (error) { const failure = documentReadFailure(error); return { error: failure.code, status: failure.status }; }
    if (locked.revision !== draft.revision || locked.sha256 !== draft.sha256 || locked.pageCount !== draft.pageCount || createHash("sha256").update(lockedBytes).digest("hex") !== draft.sha256 || locked.sourceReviewedRevision !== draft.revision || locked.sourceReviewedSha256 !== draft.sha256 || !locked.sourceReviewedAt || locked.senderAddress !== snapshot.senderAddress || locked.recipientAddress !== snapshot.recipientAddress) return { error: "review_not_current" as const, status: 409 };
    const [stillExists] = await tx.select({ id: uploadedLetterSnapshots.id }).from(uploadedLetterSnapshots).where(and(eq(uploadedLetterSnapshots.id, snapshot.id), eq(uploadedLetterSnapshots.draftId, id))).limit(1);
    if (!stillExists) return { error: "review_not_current" as const, status: 409 };
    const [existing] = await tx.select(metadata).from(uploadedLetterPreviews).where(eq(uploadedLetterPreviews.draftId, id)).limit(1);
    if (existing && existing.snapshotId === snapshot.id && existing.revision === draft.revision) return { item: existing, created: false };
    await tx.delete(uploadedLetterPreviews).where(eq(uploadedLetterPreviews.draftId, id));
    const [item] = await tx.insert(uploadedLetterPreviews).values({ draftId: id, snapshotId: snapshot.id, revision: draft.revision, sha256, pdfData: encryptedPreview, pdfSize: bytes.byteLength, pageCount: draft.pageCount + 1 }).returning(metadata);
    return { item, created: true };
  });
  if (result.error) return apiError(result.error, result.status);
  return Response.json(result.item, { status: result.created ? 201 : 200, headers });
}
