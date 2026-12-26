import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { listArchive } from "@/lib/paperless/archive";

export const dynamic = "force-dynamic";

/**
 * GET /api/paperless/documents — read-only search against the configured
 * Paperless-ngx archive. Restricted to authenticated administrators because
 * the server token grants access across the full Paperless instance.
 */
export async function GET(req: Request) {
  if (!(await isAdminAuthenticated(req))) {
    return apiError("admin_unauthorized", 401);
  }

  const url = new URL(req.url);
  const rawPage = Number(url.searchParams.get("page") ?? 1);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const query = url.searchParams.get("q") ?? "";

  const status = await listArchive(query, page);
  return NextResponse.json(status, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
