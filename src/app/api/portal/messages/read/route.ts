import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { portalMessages } from "@/db/schema";
import { parseBody } from "@/lib/api";
import { portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  await db.update(portalMessages).set({ readAt: new Date() }).where(and(
    eq(portalMessages.userId, user.id), eq(portalMessages.sender, "staff"),
    isNull(portalMessages.readAt), inArray(portalMessages.id, parsed.data.ids),
  ));
  return privateJson({ ok: true });
}
