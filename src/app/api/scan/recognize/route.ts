import { NextResponse, after } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { allowCall } from '@/lib/limits';
import { createScanTask, joinedText, readScanTask, runScanTask } from '@/lib/scan-tasks';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 12 * 1024 * 1024; // per pagina
const MAX_FILES = 10;
// Pagina's die door Paperless OCR kunnen (PDF + afbeeldingen). HEIC/WEBP niet gegarandeerd.
const ALLOWED = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/tiff']);

/**
 * Server-side tekstherkenning via Paperless-ngx (OCRmyPDF + tesseract op jullie ICT).
 *
 * `POST` neemt de pagina's aan, zet een taak in de database en antwoordt met **202**
 * en een `taskId`; het OCR-werk loopt daarna door. Voorheen blokkeerde deze route
 * tot 75 seconden per pagina — langer dan de 60 s die een ingress toestaat, waardoor
 * een geslaagde scan als gateway-fout bij de klant terugkwam. De client pollt
 * `GET ?taskId=…` tot de taak klaar is en herkent mislukte pagina's lokaal.
 *
 * Let op: de pagina wordt als document in het persoonlijke archief van de gebruiker
 * weggeschreven (getagd met diens eigen tag) en daar herkend.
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

  const inputs = await Promise.all(
    files.map(async (file) => ({
      name: file.name || 'scan.jpg',
      type: file.type,
      buffer: Buffer.from(await file.arrayBuffer()),
    })),
  );
  const taskId = await createScanTask(user.id, inputs.length);

  // Na het antwoord verder werken: de klant heeft zijn 202 dan al binnen.
  try {
    after(() => runScanTask(taskId, user.id, inputs));
  } catch {
    // Runtime zonder `after()`: dan synchroon. Liever traag dan een taak die nooit loopt.
    await runScanTask(taskId, user.id, inputs);
  }

  return NextResponse.json({ taskId, pages: inputs.length, status: 'pending' }, { status: 202 });
}

/** Status van een scanopdracht: 202 zolang Paperless bezig is, 200 als hij klaar is. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  const taskId = new URL(req.url).searchParams.get('taskId') ?? '';
  const view = await readScanTask(user.id, taskId);
  if (!view.ok) {
    return NextResponse.json({ error: 'Onbekende opdracht' }, { status: 404 });
  }
  if (view.status === 'pending') {
    return NextResponse.json({ status: 'pending', pages: view.pageCount }, { status: 202 });
  }
  if (view.status === 'failed') {
    return NextResponse.json({ status: 'failed', reason: view.reason });
  }
  return NextResponse.json({
    status: 'done',
    text: joinedText(view.pages),
    pages: view.pages.map((page) => ({ text: page.ok ? page.text : '' })),
    documentIds: view.pages.map((page) => (page.ok ? page.documentId : null)),
    failed: view.failed,
    archived: true,
    engine: 'paperless',
  });
}
