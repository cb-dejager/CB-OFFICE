import { createHash } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { portalDocuments } from "@/db/schema";
import { apiError } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { sanitizeAttachmentName } from "@/lib/reports";
import { encryptDocumentBytes } from "@/lib/secure-document";
import { MAX_DOCUMENTS_PER_USER, MAX_DOCUMENT_BYTES, isEditable, sniffDocument } from "@/lib/portal/model";
import { ownedApplication, ownedCase, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

/** multipart: file, and either applicationId or caseId. */
export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const limit = rateLimit(`portal-upload:${user.id}`, 40, 3_600_000);
  if (!limit.allowed) return rateLimitedResponse(limit, "too_many_requests");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return apiError("attachment_too_large", 413);

  let form: FormData;
  try { form = await req.formData(); } catch { return apiError("invalid_input", 400); }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return apiError("invalid_input", 422);
  if (file.size > MAX_DOCUMENT_BYTES) return apiError("attachment_too_large", 413);

  const applicationId = form.get("applicationId");
  let caseId = form.get("caseId");
  if (typeof applicationId === "string" && applicationId) {
    const application = await ownedApplication(user.id, applicationId);
    if (!application) return apiError("not_found", 404);
    if (!isEditable(application.status)) return apiError("not_editable", 409);
    caseId = application.caseId;
  }
  if (typeof caseId !== "string" || !(await ownedCase(user.id, caseId))) return apiError("not_found", 404);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = sniffDocument(bytes);
  if (!mimeType) return apiError("attachment_unsupported", 415);
  const [{ total }] = await db.select({ total: count() }).from(portalDocuments).where(eq(portalDocuments.userId, user.id));
  if (total >= MAX_DOCUMENTS_PER_USER) return apiError("quota_exceeded", 409);

  let data: Buffer;
  // Fail closed: without an encryption key nothing is stored.
  try { data = encryptDocumentBytes(bytes); } catch { return apiError("document_unavailable", 503); }

  const [row] = await db.insert(portalDocuments).values({
    userId: user.id,
    caseId,
    applicationId: typeof applicationId === "string" && applicationId ? applicationId : null,
    filename: sanitizeAttachmentName(file.name),
    mimeType,
    size: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    data,
  }).returning({ id: portalDocuments.id });
  void recordActivity({ userId: user.id, action: "portal.document.upload", detail: { id: row.id } });
  return privateJson({ id: row.id }, 201);
}
