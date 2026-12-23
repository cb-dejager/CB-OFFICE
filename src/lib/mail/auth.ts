/** /v1 is for the operator only: a service key or a verified admin session. Fails closed. */
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { validApiKey } from "./api-key";

/** Returns an error response, or null when the request may proceed. */
export async function guardMail(req: Request): Promise<Response | null> {
  if (validApiKey(req.headers.get("authorization"))) return null;
  if (req.method !== "GET") {
    // Cookie authentication must not be usable from another site.
    if (req.headers.get("sec-fetch-site") === "cross-site") return apiError("forbidden", 403);
    if (!req.headers.get("content-type")?.startsWith("application/json")) return apiError("unsupported_media_type", 415);
  }
  return (await isAdminAuthenticated(req)) ? null : apiError("unauthorized", 401);
}
