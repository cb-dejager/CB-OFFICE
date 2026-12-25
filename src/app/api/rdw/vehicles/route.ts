import { NextResponse } from "next/server";
import { and, desc, eq, like } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { deadlines } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import {
  VEHICLE_NOTE_PREFIX,
  decodeVehicleNote,
  encodeVehicleNote,
  normalizeKenteken,
} from "@/lib/rdw/client";

export const dynamic = "force-dynamic";

const vehicleSaveSchema = z.object({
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

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const rows = await db
    .select()
    .from(deadlines)
    .where(and(eq(deadlines.userId, user.id), like(deadlines.note, `${VEHICLE_NOTE_PREFIX}%`)))
    .orderBy(desc(deadlines.updatedAt));

  const vehicles = rows
    .map((row) => {
      const data = decodeVehicleNote(row.note);
      if (!data) return null;
      return {
        id: row.id,
        dueOn: row.dueOn,
        remindDays: row.remindDays,
        updatedAt: row.updatedAt,
        ...data,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return NextResponse.json({ vehicles }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = vehicleSaveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const data = parsed.data;
  const plate = normalizeKenteken(data.kenteken);
  const dueOn = data.apkVervaldatum ?? new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
  const note = encodeVehicleNote({
    kenteken: plate,
    merk: data.merk,
    handelsbenaming: data.handelsbenaming,
    voertuigsoort: data.voertuigsoort,
    eersteToelating: data.eersteToelating ?? null,
    apkVervaldatum: data.apkVervaldatum ?? null,
    finLast4: data.finLast4 ?? null,
    note: data.note,
  });

  const [created] = await db
    .insert(deadlines)
    .values({
      userId: user.id,
      title: `APK: ${plate}${data.merk ? ` (${data.merk})` : ""}`.slice(0, 180),
      dueOn,
      remindDays: data.remindDays === undefined ? 14 : data.remindDays,
      note,
    })
    .returning();

  return NextResponse.json({ id: created.id, kenteken: plate, dueOn: created.dueOn, remindDays: created.remindDays }, { status: 201 });
}
