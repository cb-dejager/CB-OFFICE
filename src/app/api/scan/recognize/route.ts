import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { recognizeArchivedPage } from '@/lib/archive';
import { allowCall } from '@/lib/limits';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 12 * 1024 * 1024; // per pagina
const MAX_FILES = 10;
// Pagina's die door Paperless OCR kunnen (PDF + afbeeldingen). HEIC/WEBP niet gegarandeerd.
const ALLOWED = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/tiff']);

/**
 * Server-side tekstherkenning via Paperless-ngx (OCRmyPDF + tesseract op jullie ICT).
 * Let op: de pagina wordt hierbij als document in het persoonlijke archief van de
 * gebruiker weggeschreven (getagd met diens eigen tag) en daar herkend.
 * Demo-accounts: 403 — de client valt dan terug op lokale tesseract.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  if (user.isDemo) {
    return NextResponse.json({ error: 'Demo-accounts gebruiken lokale herkenning' }, { status: 403 });
  }
  if (!allowCall('scan', user.id)) {
    return NextResponse.json({ error: 'Uurlimiet bereikt' }, { status: 429 });
  }
  if (Number(req.headers.get('content-length')) > MAX_FILES * MAX_BYTES * 1.05) {
    return NextResponse.json({ error: 'Te veel data' }, { status: 413 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: 'Geen bestand meegegeven' }, { status: 400 });
  }
  const files = form.getAll('files').filter((f): f is File => typeof f !== 'string');
  if (files.length === 0 || files.length > MAX_FILES) {
    return NextResponse.json({ error: `1 tot ${MAX_FILES} pagina's meegegeven` }, { status: 400 });
  }
  for (const file of files) {
    if (!ALLOWED.has(file.type)) {
      return NextResponse.json({ error: 'Alleen PDF, PNG, JPEG of TIFF' }, { status: 415 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'Pagina groter dan 12 MB' }, { status: 413 });
    }
  }

  const pages: { text: string; documentId: number | null }[] = [];
  for (const file of files) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await recognizeArchivedPage(user.id, { name: file.name || 'scan.jpg', type: file.type, buffer });
    if (!result.ok) {
      const status = result.reason === 'unconfigured' ? 503 : result.reason === 'timeout' ? 504 : 502;
      return NextResponse.json({ error: 'Herkenning via Paperless is niet gelukt', reason: result.reason }, { status });
    }
    pages.push({ text: result.text, documentId: result.documentId });
  }

  const text = pages.map((p) => p.text).join('\n\n').trim().slice(0, 30000);
  if (!text) {
    return NextResponse.json({ error: 'Paperless leverde geen tekst terug', reason: 'empty' }, { status: 502 });
  }
  return NextResponse.json({
    text,
    pages: pages.map((p) => ({ text: p.text })),
    documentIds: pages.map((p) => p.documentId),
    archived: true,
    engine: 'paperless',
  });
}
