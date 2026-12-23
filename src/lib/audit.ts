import { db } from "@/db";
import { activityLog, emailLog } from "@/db/schema";

type ActivityInput = {
  userId?: string | null;
  action: string;
  detail?: Record<string, unknown> | null;
  ip?: string | null;
};

type EmailInput = {
  direction: "in" | "out";
  kind?: string;
  toAddress?: string | null;
  fromAddress?: string | null;
  subject?: string | null;
  status?: string;
  providerCode?: string | null;
  userId?: string | null;
  leadId?: string | null;
  campaignId?: string | null;
};

/**
 * Always-on audit trail. Failures are swallowed on purpose: logging must never
 * break the primary action it observes.
 */
export async function recordActivity(input: ActivityInput): Promise<void> {
  try {
    await db.insert(activityLog).values({
      userId: input.userId ?? null,
      action: input.action,
      detail: input.detail ?? null,
      ip: input.ip ?? null,
    });
  } catch {
    // best-effort only
  }
}

/** Logs a sent/received email. Callers gate on whether email is configured. */
export async function recordEmail(input: EmailInput): Promise<void> {
  try {
    await db.insert(emailLog).values({
      direction: input.direction,
      kind: input.kind ?? "out",
      toAddress: input.toAddress ?? null,
      fromAddress: input.fromAddress ?? null,
      subject: input.subject ?? null,
      status: input.status ?? "sent",
      providerCode: input.providerCode ?? null,
      userId: input.userId ?? null,
      leadId: input.leadId ?? null,
      campaignId: input.campaignId ?? null,
    });
  } catch {
    // best-effort only
  }
}

/** Best-effort client address from proxy headers, capped to a safe length. */
export function clientIp(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim().slice(0, 64) ?? null;
  return req.headers.get("x-real-ip")?.slice(0, 64) ?? null;
}
