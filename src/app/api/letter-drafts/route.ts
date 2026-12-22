import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { uploadedLetterDrafts, users } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { extractPdfText, PdfImportError } from "@/lib/postal/pdf-text";
import { readPdfUpload, UploadBodyError } from "@/lib/postal/multipart";
import { draftAddressSchema } from "@/lib/postal/draft-address";
import { encryptDocumentBytes } from "@/lib/secure-document";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const LIMIT = 5;
const privateHeaders = { "Cache-Control": "private, no-store" };
const metadata = {
  id: uploadedLetterDrafts.id, filename: uploadedLetterDrafts.filename,
  pdfSize: uploadedLetterDrafts.pdfSize, pageCount: uploadedLetterDrafts.pageCount,
  senderAddress: uploadedLetterDrafts.senderAddress, recipientAddress: uploadedLetterDrafts.recipientAddress,
  revision: uploadedLetterDrafts.revision, sourceReviewedAt: uploadedLetterDrafts.sourceReviewedAt, sourceReviewedRevision: uploadedLetterDrafts.sourceReviewedRevision, createdAt: uploadedLetterDrafts.createdAt,
};

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const items = await db.select(metadata).from(uploadedLetterDrafts).where(eq(uploadedLetterDrafts.userId, user.id)).orderBy(desc(uploadedLetterDrafts.createdAt));
  return NextResponse.json({ items }, { headers: privateHeaders });
}

/** Explicitly save an original PDF. A per-owner row lock serialises the quota check. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  // The demo login is shared; never persist a visitor’s document in it.
  if (user.email.toLowerCase() === "demo@postai.app") return apiError("demo_account_disabled", 403);
  if (!rateLimit(`letter-draft:${user.id}`, 20, 60 * 60 * 1000).allowed) return apiError("too_many_requests", 429);
  let upload: Awaited<ReturnType<typeof readPdfUpload>>;
  let pages: number;
  try {
    upload = await readPdfUpload(req);
    pages = (await extractPdfText(upload.bytes)).pages;
  } catch (error) {
    if (error instanceof UploadBodyError) return apiError("invalid_input", error.status);
    if (error instanceof PdfImportError) return apiError(error.code, 422);
    return apiError("invalid_input", 400);
  }
  if (upload.form.getAll("senderAddress").length > 1 || upload.form.getAll("recipientAddress").length > 1) return apiError("invalid_input", 422);
  const addresses = draftAddressSchema.safeParse({ senderAddress: upload.form.get("senderAddress") ?? "", recipientAddress: upload.form.get("recipientAddress") ?? "" });
  if (!addresses.success) return apiError("invalid_input", 422);
  const sha256 = createHash("sha256").update(upload.bytes).digest("hex");
  let encryptedPdfData: Buffer;
  try {
    encryptedPdfData = encryptDocumentBytes(upload.bytes);
  } catch {
    return apiError("document_encryption_not_configured", 503);
  }
  const row = await db.transaction(async (tx) => {
    const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("update");
    if (!owner) return null;
    const drafts = await tx.select({ id: uploadedLetterDrafts.id }).from(uploadedLetterDrafts).where(eq(uploadedLetterDrafts.userId, user.id)).limit(LIMIT);
    if (drafts.length >= LIMIT) return null;
    const [created] = await tx.insert(uploadedLetterDrafts).values({
      userId: user.id, filename: upload.filename, pdfData: encryptedPdfData,
      pdfSize: upload.bytes.length, sha256, pageCount: pages, ...addresses.data,
    }).returning(metadata);
    return created;
  });
  if (!row) return apiError("draft_limit", 409);
  return NextResponse.json(row, { status: 201, headers: privateHeaders });
}
