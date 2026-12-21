import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { uploadedLetterDrafts } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";
const reviewSchema = z.object({
  revision: z.number().int().min(1).max(2_147_483_646),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  acknowledged: z.literal(true),
}).strict();

type RouteContext = { params: Promise<{ id: string }> };
/** Records a source review only, NEVER a final print approval or order. */
export async function POST(req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = reviewSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const { revision, sha256 } = parsed.data;
  const now = new Date();
  const [updated] = await db.update(uploadedLetterDrafts).set({
    sourceReviewedAt: now, sourceReviewedRevision: revision, sourceReviewedSha256: sha256,
  }).where(and(
    eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id),
    eq(uploadedLetterDrafts.revision, revision), eq(uploadedLetterDrafts.sha256, sha256),
    sql`${uploadedLetterDrafts.senderAddress} ~ '[^[:space:]]'`,
    sql`${uploadedLetterDrafts.recipientAddress} ~ '[^[:space:]]'`,
  )).returning({ sourceReviewedAt: uploadedLetterDrafts.sourceReviewedAt, sourceReviewedRevision: uploadedLetterDrafts.sourceReviewedRevision });
  if (!updated) {
    const [owned] = await db.select({ id: uploadedLetterDrafts.id }).from(uploadedLetterDrafts)
      .where(and(eq(uploadedLetterDrafts.id, id), eq(uploadedLetterDrafts.userId, user.id))).limit(1);
    return apiError(owned ? "review_not_current" : "not_found", owned ? 409 : 404);
  }
  return Response.json(updated, { headers: { "Cache-Control": "private, no-store" } });
}
