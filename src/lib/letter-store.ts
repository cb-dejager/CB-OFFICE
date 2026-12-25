import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { profiles, contacts, letters, deadlines, letterVersions } from '@/db/schema';
import { getCurrentUser } from './auth';
import { normalizeDraft, type Draft } from './drafts';
import { isDay, isId } from './office';
import { decodeMark, encodeMark, sampleMark } from './signature';
import { changesPrint } from './document-fields';

const bad = () => Response.json({ error: 'Invalid document' }, { status: 422 });
const sameData = (a: Draft, b: Draft) =>
  (Object.keys(a) as (keyof Draft)[]).every((key) => a[key] === b[key]);

export async function saveLetter(req: Request, id?: string) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (id !== undefined && !isId(id)) return bad();
  if (Number(req.headers.get('content-length')) > 480000) return bad();
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return bad();
  if (
    (payload.privateOwner !== undefined && (payload.privateOwner !== user.id || user.isDemo)) ||
    (payload.workspace !== undefined && payload.workspace !== user.id)
  )
    return Response.json({ error: 'Wrong workspace' }, { status: 403 });
  const userId = user.id;
  if (payload.creationKey !== undefined && !isId(payload.creationKey)) return bad();
  const creationKey: string | null = payload.creationKey || null;
  const own = id ? and(eq(letters.id, id), eq(letters.userId, userId)) : undefined;
  const existing = id ? (await db.select().from(letters).where(own).limit(1))[0] : null;
  if (id && !existing) return Response.json({ error: 'Not found' }, { status: 404 });
  const doc = normalizeDraft({ ...existing, ...payload });
  if (
    doc.body.length > 30000 ||
    [doc.senderAddress, doc.recipientAddress].some((s) => s.length > 350) ||
    [doc.title, doc.subject, doc.senderName, doc.recipientName].some((s) => s.length > 255)
  )
    return bad();
  if (payload.signature !== undefined && typeof payload.signature !== 'string' && payload.signature !== null)
    return bad();
  if (payload.signature === null) doc.signature = '';
  if (doc.signature) {
    const mark = decodeMark(doc.signature);
    if (!mark || !doc.body || (user.isDemo && doc.signature !== sampleMark)) return bad();
    doc.signature = doc.signature === sampleMark ? sampleMark : encodeMark(mark);
    if (existing && changesPrint(normalizeDraft(existing), doc) && !payload.resigned) doc.signature = '';
  }
  if (
    doc.contactId &&
    (!isId(doc.contactId) ||
      !(
        await db
          .select({ id: contacts.id })
          .from(contacts)
          .where(and(eq(contacts.id, doc.contactId), eq(contacts.userId, userId)))
          .limit(1)
      ).length)
  )
    return bad();
  if (
    doc.profileId &&
    (!isId(doc.profileId) ||
      !(
        await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(and(eq(profiles.id, doc.profileId), eq(profiles.userId, userId)))
          .limit(1)
      ).length)
  )
    return bad();
  const values = {
    ...doc,
    userId,
    status: 'draft',
    contactId: doc.contactId || null,
    profileId: doc.profileId || null,
    deadlineHint: isDay(doc.deadlineHint) ? doc.deadlineHint : null,
    signature: doc.signature || null,
    updatedAt: new Date(),
  };
  const task = payload.task;
  if (
    task &&
    (!isDay(task.date) ||
      ![0, 1, 3, 7, 14].includes(task.reminder) ||
      (task.id !== undefined && !isId(task.id)))
  )
    return bad();
  const letter = await db.transaction(async (tx) => {
    let saved;
    if (id) {
      const [current] = await tx.select().from(letters).where(own).for('update');
      if (!current) return null;
      const revision = current.updatedAt.toISOString();
      const previous = normalizeDraft(current);
      const changed = !sameData(previous, doc);
      if (
        changed &&
        ((payload.revision !== undefined && payload.revision !== revision) ||
          existing?.updatedAt.toISOString() !== revision)
      )
        return 'changed' as const;
      if (changed) {
        const prior = { ...previous, signature: '' };
        if (!user.isDemo && !sameData(prior, { ...doc, signature: '' })) {
          await tx
            .insert(letterVersions)
            .values({ letterId: current.id, userId, document: prior, savedAt: current.updatedAt });
          const old = await tx
            .select({ id: letterVersions.id })
            .from(letterVersions)
            .where(and(eq(letterVersions.letterId, current.id), eq(letterVersions.userId, userId)))
            .orderBy(desc(letterVersions.savedAt))
            .offset(10);
          if (old.length)
            await tx.delete(letterVersions).where(
              inArray(
                letterVersions.id,
                old.map((version) => version.id),
              ),
            );
        }
        values.updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        [saved] = await tx.update(letters).set(values).where(own).returning();
      } else saved = current;
    } else {
      [saved] = await tx
        .insert(letters)
        .values({ ...values, creationKey })
        .onConflictDoNothing({ target: [letters.userId, letters.creationKey] })
        .returning();
      if (!saved && creationKey) {
        const [original] = await tx
          .select()
          .from(letters)
          .where(and(eq(letters.userId, userId), eq(letters.creationKey, creationKey)))
          .limit(1);
        if (!original || !sameData(normalizeDraft(original), doc)) return 'changed' as const;
        return original;
      }
    }
    if (saved && task)
      await tx
        .insert(deadlines)
        .values({
          id: task.id || undefined,
          userId,
          letterId: saved.id,
          profileId: values.profileId,
          title: values.subject || values.title,
          actionDate: task.date,
          reminderDays: task.reminder,
        })
        .onConflictDoNothing();
    return saved;
  });
  if (letter === 'changed') return Response.json({ error: 'Newer revision' }, { status: 409 });
  if (!letter) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ letter }, { headers: { 'Cache-Control': 'private, no-store' } });
}
