import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { profiles, letters, deadlines } from '@/db/schema';
import { getCurrentUser } from './auth';
import { isDay, isId } from './office';
import { readJsonBody } from './request-body';

export async function writeTask(req: Request, id?: string) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const invalid = () => Response.json({ error: 'Invalid task' }, { status: 422 });
  if (id !== undefined && !isId(id)) return invalid();
  const userId = user.id;
  const own = id ? and(eq(deadlines.id, id), eq(deadlines.userId, userId)) : undefined;
  const existing = id ? (await db.select().from(deadlines).where(own).limit(1))[0] : null;
  if (id && !existing) return Response.json({ error: 'Not found' }, { status: 404 });
  const data = await readJsonBody(req, 16_000);
  if (!data) return invalid();
  const { title, actionDate, reminderDays = 7, letterId, profileId, notes, done } = { ...existing, ...data };
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 255 ||
    !isDay(actionDate) ||
    ![0, 1, 3, 7, 14].includes(reminderDays)
  )
    return invalid();
  if (
    letterId &&
    (!isId(letterId) ||
      !(
        await db
          .select({ id: letters.id })
          .from(letters)
          .where(and(eq(letters.userId, userId), eq(letters.id, letterId)))
          .limit(1)
      )[0])
  )
    return invalid();
  if (
    profileId &&
    (!isId(profileId) ||
      !(
        await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(and(eq(profiles.userId, userId), eq(profiles.id, profileId)))
          .limit(1)
      )[0])
  )
    return invalid();
  const values = {
    userId,
    letterId: letterId || null,
    profileId: profileId || null,
    title: title.trim(),
    actionDate,
    reminderDays,
    done: done === true,
    notes: typeof notes === 'string' ? notes.trim().slice(0, 3000) : '',
  };
  const [deadline] = id
    ? await db.update(deadlines).set(values).where(own).returning()
    : await db.insert(deadlines).values(values).returning();
  return Response.json({ deadline });
}
