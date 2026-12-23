import { z } from "zod";
import { parseBody } from "@/lib/api";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { askBraini } from "@/lib/portal/braini";
import { loadSnapshot, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({ question: z.string().trim().min(2).max(500), applicationId: z.string().uuid().optional() });

/** Read only. The facts come from the server, never from the browser; questions are not stored or logged. */
export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const limit = rateLimit(`portal-braini:${user.id}`, 120, 3_600_000);
  if (!limit.allowed) return rateLimitedResponse(limit, "too_many_requests");
  return privateJson(askBraini(parsed.data.question, await loadSnapshot(user), parsed.data.applicationId));
}
