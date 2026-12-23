import { createHash } from "node:crypto";
import { apiError } from "@/lib/api";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";
import { sanitizeAttachmentName } from "@/lib/reports";

/** Authorisation happens before this: it only verifies integrity and serves as a download. */
export function documentDownload(row: { data: Buffer; sha256: string; filename: string; mimeType: string }): Response {
  try {
    const bytes = decryptDocumentBytes(row.data);
    if (createHash("sha256").update(bytes).digest("hex") !== row.sha256) return apiError("source_integrity_error", 409);
    const name = sanitizeAttachmentName(row.filename);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": row.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    const failure = documentReadFailure(error);
    return apiError(failure.code, failure.status);
  }
}
