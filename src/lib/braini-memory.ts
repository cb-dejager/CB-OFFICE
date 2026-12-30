// Server-only Braini-geheugen per gebruiker: voorkeuren voor de AI-brief.
// De inhoud wordt nooit naar klantbrief-bronnen gekopieerd; ze komt alleen in
// de system-prompt van de AI zelf (en in de eigen UI van de gebruiker).

import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { brainiMemory } from '@/db/schema';

export type BrainiTone = 'formal' | 'friendly';

export type BrainiMemory = {
  senderName: string;
  signature: string;
  tone: BrainiTone;
  about: string;
};

export const EMPTY_MEMORY: BrainiMemory = { senderName: '', signature: '', tone: 'formal', about: '' };

export const LIMITS = { senderName: 255, signature: 160, about: 500 } as const;

export async function getBrainiMemory(userId: string): Promise<BrainiMemory> {
  const rows = await db
    .select({
      senderName: brainiMemory.senderName,
      signature: brainiMemory.signature,
      tone: brainiMemory.tone,
      about: brainiMemory.about,
    })
    .from(brainiMemory)
    .where(eq(brainiMemory.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return EMPTY_MEMORY;
  return {
    senderName: row.senderName ?? '',
    signature: row.signature ?? '',
    tone: row.tone === 'friendly' ? 'friendly' : 'formal',
    about: row.about ?? '',
  };
}

export function validateBrainiMemory(input: unknown): { ok: true; memory: BrainiMemory } | { ok: false; error: string } {
  const obj = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const senderName = clean(obj.senderName).slice(0, LIMITS.senderName + 1);
  const signature = clean(obj.signature).slice(0, LIMITS.signature + 1);
  const about = clean(obj.about).slice(0, LIMITS.about + 1);
  const tone: BrainiTone = obj.tone === 'friendly' ? 'friendly' : 'formal';
  if (senderName.length > LIMITS.senderName) return { ok: false, error: 'Afzendernaam te lang (max 255)' };
  if (signature.length > LIMITS.signature) return { ok: false, error: 'Afsluiting te lang (max 160)' };
  if (about.length > LIMITS.about) return { ok: false, error: 'Over-mij-tekst te lang (max 500)' };
  return { ok: true, memory: { senderName, signature, tone, about } };
}

export async function saveBrainiMemory(userId: string, memory: BrainiMemory): Promise<void> {
  await db
    .insert(brainiMemory)
    .values({ userId, ...memory, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: brainiMemory.userId,
      set: { ...memory, updatedAt: new Date() },
    });
}

/** Context voor de AI-systemprompt; alleen gevulde velden komen erin. */
export function memoryContext(memory: BrainiMemory, de: boolean): string {
  const t = (nl: string, german: string) => (de ? german : nl);
  const lines: string[] = [];
  if (memory.senderName) lines.push(t(`Afzender: ${memory.senderName}.`, `Absender: ${memory.senderName}.`));
  lines.push(
    memory.tone === 'friendly'
      ? t('Toon: vriendelijk en toegankelijk, nog steeds zakelijk.', 'Ton: freundlich und zugänglich, trotzdem geschäftlich.')
      : t('Toon: zakelijk en formeel.', 'Ton: geschäftlich und formal.'),
  );
  if (memory.signature) lines.push(t(`Sluit af met: ${memory.signature}.`, `Schließe ab mit: ${memory.signature}.`));
  if (memory.about) lines.push(t(`Over de afzender: ${memory.about}.`, `Über den Absender: ${memory.about}.`));
  return lines.length ? `\n${lines.join('\n')}` : '';
}
