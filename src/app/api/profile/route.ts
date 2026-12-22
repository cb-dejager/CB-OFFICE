import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { personalProfiles } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { encryptStoredSecret, decryptStoredSecret } from "@/lib/secure-settings";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { personalProfileSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };
const MAX_PROFILE_BODY = 256 * 1024;

/** Private profile fields are encrypted in PostgreSQL and returned only to their owner. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  if (user.email.toLowerCase() === "demo@postai.app")
    return NextResponse.json({ profile: null }, { headers: privateHeaders });

  const [row] = await db.select({ encryptedData: personalProfiles.encryptedData })
    .from(personalProfiles).where(eq(personalProfiles.userId, user.id)).limit(1);
  if (!row) return NextResponse.json({ profile: null }, { headers: privateHeaders });

  try {
    const plaintext = decryptStoredSecret(row.encryptedData);
    if (!plaintext) throw new Error("empty_profile");
    const parsed = personalProfileSchema.safeParse(JSON.parse(plaintext));
    if (!parsed.success) throw new Error("invalid_profile");
    return NextResponse.json({ profile: parsed.data }, { headers: privateHeaders });
  } catch {
    // Never fall back to plaintext or include stored profile data in logs/errors.
    return apiError("profile_unavailable", 503);
  }
}

/** Save an encrypted profile. No personal profile fields are written to localStorage. */
export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  if (user.email.toLowerCase() === "demo@postai.app") return apiError("demo_account_disabled", 403);

  const body = await readBoundedJson(req, MAX_PROFILE_BODY);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = personalProfileSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);

  let encryptedData: string;
  try {
    encryptedData = encryptStoredSecret(JSON.stringify(parsed.data));
  } catch {
    return apiError("profile_encryption_not_configured", 503);
  }

  const now = new Date();
  await db.insert(personalProfiles).values({ userId: user.id, encryptedData, updatedAt: now })
    .onConflictDoUpdate({ target: personalProfiles.userId, set: { encryptedData, updatedAt: now } });
  return NextResponse.json({ profile: parsed.data }, { headers: privateHeaders });
}

/** Delete the owner's encrypted personal profile. */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  if (user.email.toLowerCase() === "demo@postai.app") return apiError("demo_account_disabled", 403);
  await db.delete(personalProfiles).where(eq(personalProfiles.userId, user.id));
  return NextResponse.json({ ok: true }, { headers: privateHeaders });
}
