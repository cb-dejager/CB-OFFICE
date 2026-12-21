import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { apiError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { extractPdfText, PdfImportError } from "@/lib/postal/pdf-text";
import { readPdfUpload, UploadBodyError } from "@/lib/postal/multipart";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Isolated extraction primitive; not a completed upload-to-post workflow. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  if (!rateLimit(`letter-import:${user.id}`, 30, 60 * 60 * 1000).allowed) return apiError("too_many_requests", 429);
  try {
    const { bytes } = await readPdfUpload(req);
    const result = await extractPdfText(bytes);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof UploadBodyError) return apiError("invalid_input", error.status);
    if (error instanceof PdfImportError) return apiError(error.code, 422);
    return apiError("invalid_input", 400);
  }
}
