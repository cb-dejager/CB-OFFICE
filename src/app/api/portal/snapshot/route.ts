import { apiError } from "@/lib/api";
import { loadSnapshot, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  try {
    return privateJson(await loadSnapshot(user));
  } catch (cause) {
    console.error("portal snapshot failed", cause instanceof Error ? cause.name : "unknown");
    return apiError("generic", 500);
  }
}
