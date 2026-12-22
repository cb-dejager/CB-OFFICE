import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderDocuments, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { readGuestSession } from "@/lib/guest-checkout";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const access = await readGuestSession();
  if (!access) return apiError("guest_session_required", 401);
  const [row] = await db.select({
    status: orders.status,
    snapshot: orders.snapshot,
    data: orderDocuments.pdfData,
    filename: orderDocuments.filename,
    pdfSize: orderDocuments.pdfSize,
    sha256: orderDocuments.sha256,
  }).from(orders).innerJoin(orderDocuments, eq(orderDocuments.orderId, orders.id))
    .where(eq(orders.guestSessionId, access.session.id)).limit(1);
  if (!row || row.snapshot.sourceDocument !== "uploaded_pdf") return apiError("not_found", 404);
  if (row.status !== "paid" && row.status !== "sent") return apiError("order_not_paid", 409);
  let bytes: Buffer;
  try { bytes = decryptDocumentBytes(row.data); }
  catch (error) { const failure = documentReadFailure(error); return apiError(failure.code, failure.status); }
  if (bytes.byteLength !== row.pdfSize || createHash("sha256").update(bytes).digest("hex") !== row.sha256) return apiError("source_integrity_error", 409);
  const safeName = row.filename.replace(/[\r\n"\\]/g, "_");
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${safeName}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
