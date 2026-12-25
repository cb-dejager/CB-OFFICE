import { NextResponse } from "next/server";
import { and, eq, like } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { deadlines } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { VEHICLE_NOTE_PREFIX, encodeVehicleNote, normalizeKenteken } from "@/lib/rdw/client";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  kenteken: z.string().trim().min(4).max(12),
  merk: z.string().trim().max(80).default(""),
  handelsbenaming: z.string().trim().max(120).default(""),
  voertuigsoort: z.string().trim().max(80).default(""),
  eersteToelating: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  apkVervaldatum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  finLast4: z.string().trim().max(4).nullable().optional(),
  note: z.string().trim().max(300).default(""),
  remindDays: z.union([z.literal(0), z.literal(1), z.literal(3), z.literal(7), z.literal(14)]).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const data = parsed.data;
  const plate = normalizeKenteken(data.kenteken);
  const dueOn = data.apkVervaldatum ?? new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
  const [updated] = await db
    .update(deadlines)
    .set({
      title: `APK: ${plate}${data.merk ? ` (${data.merk})` : ""}`.slice(0, 180),
      dueOn,
      remindDays: data.remindDays === undefined ? 14 : data.remindDays,
      note: encodeVehicleNote({
        kenteken: plate,
        merk: data.merk,
        handelsbenaming: data.handelsbenaming,
        voertuigsoort: data.voertuigsoort,
        eersteToelating: data.eersteToelating ?? null,
        apkVervaldatum: data.apkVervaldatum ?? null,
        finLast4: data.finLast4 ?? null,
        note: data.note,
      }),
      updatedAt: new Date(),
    })
    .where(and(eq(deadlines.id, id), eq(deadlines.userId, user.id), like(deadlines.note, `${VEHICLE_NOTE_PREFIX}%`)))
    .returning();

  if (!updated) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true, id: updated.id });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const [deleted] = await db
    .delete(deadlines)
    .where(and(eq(deadlines.id, id), eq(deadlines.userId, user.id), like(deadlines.note, `${VEHICLE_NOTE_PREFIX}%`)))
    .returning({ id: deadlines.id });

  if (!deleted) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
