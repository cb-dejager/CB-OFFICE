import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { guestOrderDrafts, guestOrderSessions, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { readGuestSession, decodeGuestDraftData, encodeGuestDraftData, requiredGuestCheckoutData, isSameOriginMutation } from "@/lib/guest-checkout";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const schema = z.object({
  revision: z.number().int().positive().max(2_147_483_646),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  acknowledged: z.literal(true),
}).strict();

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const access = await readGuestSession();
  if (!access) return apiError("guest_session_required", 401);
  if (access.session.claimedByUserId) return apiError("guest_session_claimed", 409);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const input = schema.safeParse(body.value);
  if (!input.success) return apiError("invalid_input", 422);

  const result = await db.transaction(async (tx) => {
    const [session] = await tx.select().from(guestOrderSessions).where(eq(guestOrderSessions.id, access.session.id)).for("update").limit(1);
    if (!session || session.expiresAt <= new Date() || session.claimedByUserId) return { error: "guest_session_required" as const, status: 401 };
    const [draft] = await tx.select().from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, session.id)).for("update").limit(1);
    if (!draft) return { error: "not_found" as const, status: 404 };
    if (draft.revision !== input.data.revision || draft.sha256 !== input.data.sha256) return { error: "source_integrity_error" as const, status: 409 };
    const [existingOrder] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.guestSessionId, session.id)).limit(1);
    if (existingOrder) return { error: "guest_order_exists" as const, status: 409 };
    let data;
    try { data = decodeGuestDraftData(draft.encryptedData); }
    catch { return { error: "guest_draft_unavailable" as const, status: 503 };
    }
    if (!requiredGuestCheckoutData(data)) return { error: "guest_addresses_required" as const, status: 422 };
    let bytes: Buffer;
    try { bytes = decryptDocumentBytes(draft.pdfData); }
    catch (error) { const failure = documentReadFailure(error); return { error: failure.code, status: failure.status }; }
    if (bytes.byteLength !== draft.pdfSize || createHash("sha256").update(bytes).digest("hex") !== draft.sha256) {
      return { error: "source_integrity_error" as const, status: 409 };
    }
    const reviewedAt = new Date().toISOString();
    let encryptedData: string;
    try { encryptedData = encodeGuestDraftData({ ...data, review: { revision: draft.revision, sha256: draft.sha256, reviewedAt } }); }
    catch { return { error: "document_encryption_not_configured" as const, status: 503 };
    }
    await tx.update(guestOrderDrafts).set({ encryptedData, updatedAt: new Date() }).where(and(eq(guestOrderDrafts.id, draft.id), eq(guestOrderDrafts.revision, draft.revision)));
    return { reviewedAt, revision: draft.revision, sha256: draft.sha256 };
  });
  if (result.error) return apiError(result.error, result.status ?? 500);
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
