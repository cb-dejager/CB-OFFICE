import { z } from "zod";
import { apiError } from "@/lib/api";
import { guardMail } from "@/lib/mail/auth";
import { isValidBarcode } from "@/lib/mail/barcode";
import { listByStatus, scan } from "@/lib/mail/service";

export const dynamic = "force-dynamic";

const name = z.string().trim().min(1).max(60);
// Not .strict(): the preview fallback may add `sessionToken` to the JSON body.
const schema = z.object({
  target_status: z.enum(["PRINTED", "READY_FOR_PICKUP", "DISPATCHED", "RETURNED", "CANCELLED"]),
  station: name,
  operator_id: name,
  idempotency_key: z.string().trim().min(8).max(100),
});

export async function POST(req: Request, ctx: { params: Promise<{ barcode: string }> }) {
  const denied = await guardMail(req);
  if (denied) return denied;
  const { barcode } = await ctx.params;
  // A failed check digit means a misread or typo, not an unknown letter.
  if (!isValidBarcode(barcode)) return apiError("invalid_barcode", 422);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid_input", 422);
  const { target_status: target, station, operator_id: operatorId, idempotency_key: idempotencyKey } = parsed.data;
  const result = await scan({ barcode, target, station, operatorId, idempotencyKey });
  if (!result.ok) return Response.json({ error: result.error, barcode, status: result.status ?? null }, { status: result.error === "unknown_barcode" ? 404 : 409 });
  return Response.json({ barcode, status: result.status, duplicate: result.duplicate, ready_count: (await listByStatus("READY_FOR_PICKUP")).count });
}
