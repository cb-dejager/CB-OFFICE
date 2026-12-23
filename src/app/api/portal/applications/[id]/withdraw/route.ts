import { apiError } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { UUID, portalUser, privateJson } from "@/lib/portal/server";
import { transition } from "@/lib/portal/workflow";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const result = await transition({ actor: "user", applicationId: id, userId: user.id, to: "withdrawn" });
  if (result !== "ok") return apiError(result, result === "not_found" ? 404 : 409);
  void recordActivity({ userId: user.id, action: "portal.application.withdraw", detail: { id } });
  return privateJson({ ok: true });
}
