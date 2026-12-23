import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { mailItems } from "@/db/schema";
import { apiError } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { ArchiveError, archiveFromEnv } from "@/lib/mail/archive";
import { guardMail } from "@/lib/mail/auth";
import { isValidBarcode } from "@/lib/mail/barcode";

export const dynamic = "force-dynamic";

const schema = z.object({ barcode: z.string(), paperless_doc_id: z.number().int().positive().max(2_147_483_647) });

export async function POST(req: Request) {
  const denied = await guardMail(req);
  if (denied) return denied;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid_input", 422);
  const { barcode, paperless_doc_id: documentId } = parsed.data;
  if (!isValidBarcode(barcode)) return apiError("invalid_barcode", 422);
  const [item] = await db.select({ id: mailItems.id, linked: mailItems.paperlessDocId }).from(mailItems).where(eq(mailItems.barcode, barcode));
  if (!item) return apiError("unknown_barcode", 404);
  if (item.linked !== null && item.linked !== documentId) return apiError("already_linked", 409);
  let adapter: string;
  try {
    const archive = archiveFromEnv();
    await archive.setPostId(documentId, barcode);
    adapter = archive.name;
  } catch (error) {
    if (!(error instanceof ArchiveError)) throw error;
    return apiError(error.message === "misconfigured" ? "archive_misconfigured" : "archive_unavailable", 502);
  }
  await db.update(mailItems).set({ paperlessDocId: documentId, updatedAt: new Date() }).where(eq(mailItems.id, item.id));
  void recordActivity({ action: "mail.paperless_link", detail: { barcode, documentId, adapter } });
  // `adapter: "mock"` means nothing was written to a real archive.
  return Response.json({ barcode, paperless_doc_id: documentId, adapter });
}
