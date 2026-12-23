import { z } from "zod";
import { db } from "@/db";
import { portalApplications, portalCases, portalEvents } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { APPLICATION_TYPES } from "@/lib/portal/model";
import { newReference, ownedCase, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  type: z.enum(["schreiben", "unterlagen", "gespraech", "frage"]),
  caseId: z.string().uuid().optional(),
});

/** Creates a draft, together with its case when none is chosen. */
export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { type, caseId } = parsed.data;
  if (caseId && !(await ownedCase(user.id, caseId))) return apiError("not_found", 404);

  const id = await db.transaction(async (tx) => {
    let target = caseId;
    if (!target) {
      const [created] = await tx.insert(portalCases)
        .values({ userId: user.id, reference: newReference(), title: APPLICATION_TYPES[type].title })
        .returning({ id: portalCases.id });
      target = created.id;
    }
    const [application] = await tx.insert(portalApplications).values({ userId: user.id, caseId: target, type }).returning({ id: portalApplications.id });
    await tx.insert(portalEvents).values({ userId: user.id, applicationId: application.id, actor: "user", toStatus: "draft" });
    return application.id;
  });
  void recordActivity({ userId: user.id, action: "portal.application.create", detail: { id, type } });
  return privateJson({ id }, 201);
}
