import { apiError } from "@/lib/api";
import { guardMail } from "@/lib/mail/auth";
import { LetterRuleError, mailItemSchema } from "@/lib/mail/letter";
import { createMailItem, listByStatus } from "@/lib/mail/service";
import { MAIL_STATUSES, type MailStatus } from "@/lib/mail/status";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const denied = await guardMail(req);
  if (denied) return denied;
  const status = new URL(req.url).searchParams.get("status") as MailStatus;
  if (!MAIL_STATUSES.includes(status)) return apiError("invalid_status", 422);
  return Response.json(await listByStatus(status), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const denied = await guardMail(req);
  if (denied) return denied;
  const parsed = mailItemSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid_input", fields: [...new Set(parsed.error.issues.map((i) => i.path.join(".")))] }, { status: 422 });
  try {
    return Response.json(await createMailItem(parsed.data), { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof LetterRuleError) return apiError(error.code, 422);
    if (error instanceof RangeError) return apiError(error.message, 409);
    // Renderer or encryption not available. Never log letter content.
    console.error("mail item creation failed:", error instanceof Error ? error.name : "unknown");
    return apiError("rendering_unavailable", 503);
  }
}
