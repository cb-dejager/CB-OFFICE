import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mailItems } from "@/db/schema";
import { apiError } from "@/lib/api";
import { guardMail } from "@/lib/mail/auth";
import { isValidBarcode } from "@/lib/mail/barcode";
import { documentDownload } from "@/lib/portal/documents";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ barcode: string }> }) {
  const denied = await guardMail(req);
  if (denied) return denied;
  const { barcode } = await ctx.params;
  if (!isValidBarcode(barcode)) return apiError("invalid_barcode", 422);
  const [row] = await db.select({ data: mailItems.pdfData, sha256: mailItems.pdfSha256 }).from(mailItems).where(eq(mailItems.barcode, barcode));
  if (!row) return apiError("unknown_barcode", 404);
  const response = documentDownload({ ...row, filename: `${barcode}.pdf`, mimeType: "application/pdf" });
  if (response.ok) response.headers.set("X-Mail-Barcode", barcode);
  return response;
}
