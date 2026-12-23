import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { guestOrderDrafts, guestOrderSessions, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { rateLimit } from "@/lib/rate-limit";
import { extractPdfText, PdfImportError } from "@/lib/postal/pdf-text";
import { readPdfUpload, UploadBodyError } from "@/lib/postal/multipart";
import { encryptDocumentBytes } from "@/lib/secure-document";
import {
  createOrReadGuestSession,
  readGuestSession,
  decodeGuestDraftData,
  emptyGuestDraftData,
  encodeGuestDraftData,
  guestDraftDataForClient,
  guestDraftDataSchema,
  isSameOriginMutation,
  setGuestSessionCookie,
} from "@/lib/guest-checkout";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store" };
const addressUpdateSchema = z.object({
  revision: z.number().int().positive().max(2_147_483_646),
  sender: guestDraftDataSchema.shape.sender,
  recipient: guestDraftDataSchema.shape.recipient,
}).strict();
const uploadIdentitySchema = z.object({
  senderName: z.string().max(120).optional().default(""),
  senderCountry: z.enum(["NL", "DE"]).optional().default("DE"),
}).strict();

function clientAddress(req: Request) {
  return (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim().slice(0, 80);
}

export async function GET() {
  const access = await createOrReadGuestSessionForRead();
  if (!access) return apiError("guest_session_required", 401);
  const { session } = access;
  if (session.claimedByUserId) return apiError("guest_session_claimed", 409);
  const [draft] = await db.select().from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, session.id)).limit(1);
  if (!draft) return apiError("not_found", 404);
  let data;
  try { data = decodeGuestDraftData(draft.encryptedData); }
  catch { return apiError("guest_draft_unavailable", 503); }
  return NextResponse.json({
    id: draft.id,
    filename: draft.filename,
    pdfSize: draft.pdfSize,
    pageCount: draft.pageCount,
    sha256: draft.sha256,
    revision: draft.revision,
    ...guestDraftDataForClient(data),
  }, { headers: privateHeaders });
}

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  if (!rateLimit(`guest-upload-ip:${clientAddress(req)}`, 12, 60 * 60 * 1000).allowed) return apiError("too_many_requests", 429);

  let upload: Awaited<ReturnType<typeof readPdfUpload>>;
  let parsedPdf: Awaited<ReturnType<typeof extractPdfText>>;
  try {
    upload = await readPdfUpload(req);
    parsedPdf = await extractPdfText(upload.bytes);
  } catch (error) {
    if (error instanceof UploadBodyError) return apiError("invalid_input", error.status);
    if (error instanceof PdfImportError) return apiError(error.code, 422);
    return apiError("invalid_input", 400);
  }

  const identityInput = uploadIdentitySchema.safeParse({
    ...(upload.form.has("senderName") ? { senderName: upload.form.get("senderName") } : {}),
    ...(upload.form.has("senderCountry") ? { senderCountry: upload.form.get("senderCountry") } : {}),
  });
  if (!identityInput.success || upload.form.getAll("senderName").length > 1 || upload.form.getAll("senderCountry").length > 1) return apiError("invalid_input", 422);
  const initialData = emptyGuestDraftData();
  initialData.sender.name = identityInput.data.senderName.trim();
  initialData.sender.country = identityInput.data.senderCountry;
  initialData.recipient.country = identityInput.data.senderCountry;
  const initialDataValidation = guestDraftDataSchema.safeParse(initialData);
  if (!initialDataValidation.success) return apiError("invalid_input", 422);

  let encryptedPdfData: Buffer;
  let encryptedData: string;
  try {
    encryptedPdfData = encryptDocumentBytes(upload.bytes);
    encryptedData = encodeGuestDraftData(initialDataValidation.data);
  } catch {
    return apiError("document_encryption_not_configured", 503);
  }
  const sha256 = createHash("sha256").update(upload.bytes).digest("hex");
  const access = await createOrReadGuestSession(req);
  if (access.session.claimedByUserId) return apiError("guest_session_claimed", 409);

  const result = await db.transaction(async (tx) => {
    const [lockedSession] = await tx.select().from(guestOrderSessions)
      .where(eq(guestOrderSessions.id, access.session.id)).for("update").limit(1);
    if (!lockedSession || lockedSession.expiresAt <= new Date() || lockedSession.claimedByUserId) return { error: "guest_session_required" as const, status: 401 };
    const [existingOrder] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.guestSessionId, lockedSession.id)).limit(1);
    if (existingOrder) return { error: "guest_order_exists" as const, status: 409 };
    const [existing] = await tx.select({ id: guestOrderDrafts.id, revision: guestOrderDrafts.revision })
      .from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, lockedSession.id)).for("update").limit(1);
    if (existing) {
      const [updated] = await tx.update(guestOrderDrafts).set({
        filename: upload.filename,
        pdfData: encryptedPdfData,
        pdfSize: upload.bytes.length,
        sha256,
        pageCount: parsedPdf.pages,
        encryptedData,
        revision: sql`${guestOrderDrafts.revision} + 1`,
        updatedAt: new Date(),
      }).where(eq(guestOrderDrafts.id, existing.id)).returning();
      return { draft: updated!, revision: existing.revision + 1 };
    }
    const [created] = await tx.insert(guestOrderDrafts).values({
      guestSessionId: lockedSession.id,
      filename: upload.filename,
      pdfData: encryptedPdfData,
      pdfSize: upload.bytes.length,
      sha256,
      pageCount: parsedPdf.pages,
      encryptedData,
      revision: 1,
    }).returning();
    return { draft: created!, revision: 1 };
  });
  if (result.error) return apiError(result.error, result.status ?? 500);

  const response = NextResponse.json({
    id: result.draft.id,
    filename: result.draft.filename,
    pdfSize: result.draft.pdfSize,
    pageCount: result.draft.pageCount,
    sha256: result.draft.sha256,
    revision: result.revision,
    ...guestDraftDataForClient(initialDataValidation.data),
    text: parsedPdf.text,
    inspection: parsedPdf.inspection,
  }, { status: 201, headers: privateHeaders });
  if (access.created) await setGuestSessionCookie(response, req, access.token, access.session.expiresAt);
  return response;
}

export async function PATCH(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const access = await createOrReadGuestSessionForRead();
  if (!access) return apiError("guest_session_required", 401);
  if (access.session.claimedByUserId) return apiError("guest_session_claimed", 409);
  const body = await readBoundedJson(req, 16 * 1024);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = addressUpdateSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);

  const result = await db.transaction(async (tx) => {
    const [draft] = await tx.select().from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, access.session.id)).for("update").limit(1);
    if (!draft) return { error: "not_found" as const, status: 404 };
    if (draft.revision !== parsed.data.revision) return { error: "draft_changed" as const, status: 409 };
    const [existingOrder] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.guestSessionId, access.session.id)).limit(1);
    if (existingOrder) return { error: "guest_order_exists" as const, status: 409 };
    let oldData;
    try { oldData = decodeGuestDraftData(draft.encryptedData); }
    catch { return { error: "guest_draft_unavailable" as const, status: 503 };
    }
    let encryptedData: string;
    try {
      encryptedData = encodeGuestDraftData({ sender: parsed.data.sender, recipient: parsed.data.recipient, review: null });
    } catch {
      return { error: "document_encryption_not_configured" as const, status: 503 };
    }
    const [updated] = await tx.update(guestOrderDrafts).set({
      encryptedData,
      revision: sql`${guestOrderDrafts.revision} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(guestOrderDrafts.id, draft.id), eq(guestOrderDrafts.revision, parsed.data.revision))).returning();
    if (!updated) return { error: "draft_changed" as const, status: 409 };
    return { draft: updated };
  });
  if (result.error) return apiError(result.error, result.status ?? 500);
  return NextResponse.json({
    revision: result.draft.revision,
    reviewedAt: null,
    reviewedRevision: null,
    reviewedSha256: null,
  }, { headers: privateHeaders });
}

async function createOrReadGuestSessionForRead() {
  return readGuestSession();
}
