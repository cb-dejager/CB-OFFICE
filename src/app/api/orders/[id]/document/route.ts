import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orderDocuments, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);

  const [row] = await db.select({
    status: orders.status,
    snapshot: orders.snapshot,
    data: orderDocuments.pdfData,
    filename: orderDocuments.filename,
    pdfSize: orderDocuments.pdfSize,
    sha256: orderDocuments.sha256,
  }).from(orders).innerJoin(orderDocuments, eq(orderDocuments.orderId, orders.id))
    .where(and(eq(orders.id, id), eq(orders.userId, user.id), inArray(orders.status, ["paid", "sent"]))).limit(1);
  if (!row || row.snapshot.sourceDocument !== "uploaded_pdf") return apiError("not_found", 404);

  let bytes: Buffer;
  try { bytes = decryptDocumentBytes(row.data); }
  catch (error) { const failure = documentReadFailure(error); return apiError(failure.code, failure.status); }
  if (bytes.byteLength !== row.pdfSize || createHash("sha256").update(bytes).digest("hex") !== row.sha256) {
    return apiError("source_integrity_error", 409);
  }

  const asciiFilename = row.filename.normalize("NFKD").replace(/[^\x20-\x7e]/g, "_").replace(/[;"\\]/g, "_");
  const encodedFilename = encodeURIComponent(row.filename).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
