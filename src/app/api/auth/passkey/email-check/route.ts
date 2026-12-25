import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Disabled (410 Gone): previously revealed whether an email address had an
 * account/passkey. `/login` now uses discoverable passkeys + Authentik directly.
 */
export async function POST() {
  return NextResponse.json(
    { error: "endpoint_removed" },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
