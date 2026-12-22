import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { uploadedLetterDrafts, uploadedLetterPreviews } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/validation";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const [row] = await db.select({ data: uploadedLetterPreviews.pdfData, sha256: uploadedLetterPreviews.sha256, pdfSize: uploadedLetterPreviews.pdfSize }).from(uploadedLetterPreviews)
    .innerJoin(uploadedLetterDrafts, eq(uploadedLetterPreviews.draftId, uploadedLetterDrafts.id))
    .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id), eq(uploadedLetterPreviews.revision, uploadedLetterDrafts.revision))).limit(1);
  if (!row) return apiError("not_found", 404);
  let bytes: Buffer;
  try { bytes = decryptDocumentBytes(row.data); }
  catch (error) { const failure = documentReadFailure(error, "preview"); return apiError(failure.code, failure.status); }
  if (bytes.byteLength !== row.pdfSize || createHash("sha256").update(bytes).digest("hex") !== row.sha256) return apiError("preview_integrity_error", 409);
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="proefvoorbeeld.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
