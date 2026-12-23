import { z } from "zod";
import { db } from "@/db";
import { portalAppointments } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { isValidDay } from "@/lib/portal/model";
import { berlinToday, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  topic: z.string().trim().min(3).max(160),
  preferredDate: z.string().refine(isValidDay),
  slot: z.enum(["vormittag", "nachmittag"]),
  channel: z.enum(["telefon", "video"]),
});

export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  if (parsed.data.preferredDate <= berlinToday()) return apiError("date_in_past", 422);
  const [row] = await db.insert(portalAppointments).values({ ...parsed.data, userId: user.id }).returning({ id: portalAppointments.id });
  return privateJson({ id: row.id }, 201);
}
