import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { archiveDocument } from '@/lib/archive';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 16 * 1024 * 1024; // 16 MB; Paperless verwerkt zelf de OCR.
const ALLOWED = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/tiff']);

/** Upload een scan/document naar het persoonlijke archief van de ingelogde gebruiker. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  if (user.isDemo) {
    return NextResponse.json({ error: 'Demo-accounts kunnen niet uploaden' }, { status: 403 });
  }
  if (Number(req.headers.get('content-length')) > MAX_BYTES * 1.05) {
    return NextResponse.json({ error: 'Bestand te groot (max 16 MB)' }, { status: 413 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json({ error: 'Geen bestand meegegeven' }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json({ error: 'Alleen PDF, PNG, JPEG of TIFF' }, { status: 415 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Bestand te groot (max 16 MB)' }, { status: 413 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const rawTitle = form?.get('title');
  const title = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim().slice(0, 255) : undefined;
  // Wacht op OCR/consumptie voordat de client het archief ververst. Anders kan het
  // document pas later verschijnen terwijl de upload al als geslaagd lijkt.
  // Dezelfde bytes van dezelfde gebruiker binnen tien minuten leveren hetzelfde
  // document op: een retry na een gateway-timeout archiveert niets extra's.
  const result = await archiveDocument(user.id, { name: file.name, type: file.type, buffer }, title);
  if (!result.ok) {
    const status =
      result.reason === 'unconfigured' ? 503 : result.reason === 'timeout' ? 504 : 502;
    return NextResponse.json({ error: 'Archiveren is niet gelukt', reason: result.reason }, { status });
  }
  return NextResponse.json({ ok: true, documentId: result.documentId, deduped: result.deduped });
}
