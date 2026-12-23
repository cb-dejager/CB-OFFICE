import { z } from "zod";
import { db } from "@/db";
import { portalCases } from "@/db/schema";
import { parseBody } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { newReference, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).default(""),
});

export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const [row] = await db.insert(portalCases).values({ ...parsed.data, userId: user.id, reference: newReference() }).returning();
  void recordActivity({ userId: user.id, action: "portal.case.create", detail: { id: row.id } });
  return privateJson({ id: row.id, reference: row.reference }, 201);
}
