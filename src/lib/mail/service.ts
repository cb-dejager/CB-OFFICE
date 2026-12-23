import { createHash } from "node:crypto";
import { asc, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { mailBarcodeCounters, mailItems, mailScanEvents } from "@/db/schema";
import { encryptDocumentBytes } from "@/lib/secure-document";
import { formatBarcode, MAX_SEQUENCE } from "./barcode";
import { checkLetterRules, letterHtml, type MailItemInput } from "./letter";
import { letterFonts, renderPdf } from "./render";
import { canMove, type MailStatus } from "./status";

const berlinDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const summaryColumns = {
  id: mailItems.id, barcode: mailItems.barcode, status: mailItems.status, recipient_type: mailItems.recipientType,
  recipient_lines: mailItems.recipientLines, reference: mailItems.reference, deadline_date: mailItems.deadlineDate,
  postage_mode: mailItems.postageMode, pdf_sha256: mailItems.pdfSha256, paperless_doc_id: mailItems.paperlessDocId,
  created_at: mailItems.createdAt, updated_at: mailItems.updatedAt,
};

/** One statement, so concurrent requests can never get the same number. A failed render leaves a gap. */
export async function nextBarcode(year: number): Promise<string> {
  const [row] = await db.insert(mailBarcodeCounters).values({ year, lastSequence: 1 })
    .onConflictDoUpdate({ target: mailBarcodeCounters.year, set: { lastSequence: sql`${mailBarcodeCounters.lastSequence} + 1` }, setWhere: sql`${mailBarcodeCounters.lastSequence} < ${MAX_SEQUENCE}` })
    .returning({ sequence: mailBarcodeCounters.lastSequence });
  if (!row) throw new RangeError("barcode_sequence_exhausted");
  return formatBarcode(year, row.sequence);
}

export async function createMailItem(input: MailItemInput) {
  checkLetterRules(input);
  const today = berlinDay();
  const barcode = await nextBarcode(Number(today.slice(0, 4)));
  const pdf = await renderPdf(letterHtml(input, barcode, today, await letterFonts()));
  const pdfSha256 = createHash("sha256").update(pdf).digest("hex");
  const [row] = await db.insert(mailItems).values({
    barcode, recipientType: input.recipient_type, recipientLines: input.recipient_lines, reference: input.reference ?? null,
    deadlineDate: input.deadline_date ?? null, postageMode: input.postage_mode, pdfSha256, pdfData: encryptDocumentBytes(pdf),
  }).returning({ id: mailItems.id, barcode: mailItems.barcode, status: mailItems.status });
  return { ...row, pdf_url: `/v1/mail-items/${barcode}/pdf`, pdf_sha256: pdfSha256 };
}

export async function listByStatus(status: MailStatus) {
  const [{ total }] = await db.select({ total: count() }).from(mailItems).where(eq(mailItems.status, status));
  const items = await db.select(summaryColumns).from(mailItems).where(eq(mailItems.status, status)).orderBy(asc(mailItems.updatedAt)).limit(500);
  return { count: total, items };
}

export type ScanInput = { barcode: string; target: MailStatus; station: string; operatorId: string; idempotencyKey: string };
export type ScanResult =
  | { ok: true; duplicate: boolean; status: MailStatus }
  | { ok: false; error: "unknown_barcode" | "invalid_transition" | "already_in_status" | "idempotency_conflict"; status?: MailStatus };

export async function scan(input: ScanInput): Promise<ScanResult> {
  try {
    return await db.transaction(async (tx): Promise<ScanResult> => {
      const [item] = await tx.select({ id: mailItems.id, status: mailItems.status }).from(mailItems).where(eq(mailItems.barcode, input.barcode)).for("update");
      if (!item) return { ok: false, error: "unknown_barcode" };
      // Checked after the row lock: a parallel retry waits here and then sees the first event.
      const [seen] = await tx.select().from(mailScanEvents).where(eq(mailScanEvents.idempotencyKey, input.idempotencyKey));
      if (seen) {
        return seen.mailItemId === item.id && seen.toStatus === input.target
          ? { ok: true, duplicate: true, status: item.status }
          : { ok: false, error: "idempotency_conflict", status: item.status };
      }
      if (item.status === input.target) return { ok: false, error: "already_in_status", status: item.status };
      if (!canMove(item.status, input.target)) return { ok: false, error: "invalid_transition", status: item.status };
      await tx.insert(mailScanEvents).values({
        mailItemId: item.id, barcode: input.barcode, fromStatus: item.status, toStatus: input.target,
        station: input.station, operatorId: input.operatorId, idempotencyKey: input.idempotencyKey,
      });
      await tx.update(mailItems).set({ status: input.target, updatedAt: new Date() }).where(eq(mailItems.id, item.id));
      return { ok: true, duplicate: false, status: input.target };
    });
  } catch (error) {
    // The same key used for two different letters at the same moment.
    const cause = error instanceof Error && "cause" in error ? (error.cause as { code?: string }) : (error as { code?: string });
    if (cause?.code === "23505") return { ok: false, error: "idempotency_conflict" };
    throw error;
  }
}
