import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { ensurePaperlessTag, listArchive } from '@/lib/paperless';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  try {
    // Persoonlijk archief: server-side gefilterd op de tag van deze gebruiker.
    const { tagId } = await ensurePaperlessTag(user.id);
    const status = await listArchive(url.searchParams.get('q') ?? '', page, tagId);
    return NextResponse.json(status);
  } catch {
    // Paperless geconfigureerd maar niet bereikbaar (of tag niet aan te maken):
    // geef een nette "niet bereikbaar"-status terug in plaats van een 500.
    return NextResponse.json({ configured: true, ok: false, reason: 'onbereikbaar' });
  }
}
