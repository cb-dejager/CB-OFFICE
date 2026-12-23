import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { UUID, portalUser, privateJson } from "@/lib/portal/server";
import { transition } from "@/lib/portal/workflow";

export const dynamic = "force-dynamic";

/** Submission needs an explicit confirmation and the revision the person reviewed. */
const schema = z.object({ confirm: z.literal(true), revision: z.number().int().positive() });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const result = await transition({ actor: "user", applicationId: id, userId: user.id, to: "submitted", revision: parsed.data.revision });
  if (result === "not_found") return apiError(result, 404);
  if (result !== "ok") return apiError(result, result === "incomplete" ? 422 : 409);
  void recordActivity({ userId: user.id, action: "portal.application.submit", detail: { id } });
  return privateJson({ ok: true });
}
