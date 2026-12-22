import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { guestOrderDrafts } from "@/db/schema";
import { apiError } from "@/lib/api";
import { readGuestSession } from "@/lib/guest-checkout";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const access = await readGuestSession();
  if (!access) return apiError("guest_session_required", 401);
  if (access.session.claimedByUserId) return apiError("guest_session_claimed", 409);
  const [draft] = await db.select({ data: guestOrderDrafts.pdfData, filename: guestOrderDrafts.filename, pdfSize: guestOrderDrafts.pdfSize, sha256: guestOrderDrafts.sha256 })
    .from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, access.session.id)).limit(1);
  if (!draft) return apiError("not_found", 404);
  let bytes: Buffer;
  try { bytes = decryptDocumentBytes(draft.data); }
  catch (error) { const failure = documentReadFailure(error); return apiError(failure.code, failure.status); }
  if (bytes.byteLength !== draft.pdfSize || createHash("sha256").update(bytes).digest("hex") !== draft.sha256) {
    return apiError("source_integrity_error", 409);
  }
  const safeName = draft.filename.replace(/[\r\n"\\]/g, "_");
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${safeName}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
