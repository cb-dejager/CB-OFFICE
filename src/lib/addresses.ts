import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { contacts, profiles } from '@/db/schema';
import { getCurrentUser } from './auth';
import { isId } from './office';
import { readJsonBody } from './request-body';

export async function writeAddress(req: Request, sender: boolean, id?: string) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const invalid = () => Response.json({ error: 'Invalid data' }, { status: 422 });
  if (id !== undefined && !isId(id)) return invalid();
  const userId = user.id;
  const data = await readJsonBody(req, 16_000);
  const string = (key: string, limit: number) =>
    typeof data?.[key] === 'string' ? data[key].replaceAll('\u0000', '').trim().slice(0, limit) : '';
  const common = {
    userId,
    address: string('address', 110),
    postalCode: string('postalCode', 20),
    city: string('city', 70),
    country: data?.country === 'DE' ? 'DE' : 'NL',
    email: string('email', 254),
    phone: string('phone', 50),
  };
  const missing = () => Response.json({ error: 'Not found' }, { status: 404 });
  if (sender) {
    const fullName = string('fullName', 110),
      label = string('label', 100);
    if (!fullName || !label) return invalid();
    const profile = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: profiles.id, isDefault: profiles.isDefault })
        .from(profiles)
        .where(eq(profiles.userId, userId));
      if (id && !existing.some((row) => row.id === id)) return null;
      const isDefault = data.isDefault === true || !existing.some((row) => row.isDefault);
      if (isDefault) await tx.update(profiles).set({ isDefault: false }).where(eq(profiles.userId, userId));
      const values = {
        ...common,
        label,
        fullName,
        isDefault,
        iban: string('iban', 34),
        dob: string('dob', 20),
        kvk: string('kvk', 20),
        updatedAt: new Date(),
      };
      const [row] = id
        ? await tx
            .update(profiles)
            .set(values)
            .where(and(eq(profiles.userId, userId), eq(profiles.id, id)))
            .returning()
        : await tx.insert(profiles).values(values).returning();
      return row;
    });
    return profile ? Response.json({ profile }) : missing();
  }
  const name = string('name', 110);
  if (!name) return invalid();
  const values = { ...common, name, organization: string('organization', 110), notes: string('notes', 3000) };
  const [contact] = id
    ? await db
        .update(contacts)
        .set(values)
        .where(and(eq(contacts.userId, userId), eq(contacts.id, id)))
        .returning()
    : await db.insert(contacts).values(values).returning();
  return contact ? Response.json({ contact }) : missing();
}
