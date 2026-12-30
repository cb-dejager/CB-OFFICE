// Server-only koppeling met Paperless-ngx (persoonlijk archief per gebruiker).
// Het token staat uitsluitend in de serveromgeving (PAPERLESS_TOKEN) en verlaat de server nooit.
// Isolatie: elke gebruiker krijgt één herkenbare tag (`office-<user-id-prefix>`).
// Alle list-queries filteren server-side op die tag (`tags__id__in`) en alle
// uploads krijgen die tag mee — documenten van andere gebruikers zijn dus nooit zichtbaar.

import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { paperlessTags } from '@/db/schema';

export type PaperlessDoc = {
  id: number;
  title: string;
  created: string;
  correspondent: string | null;
  documentType: string | null;
  tags: string[];
};

export type PaperlessStatus =
  | { configured: false }
  | { configured: true; ok: true; total: number; results: PaperlessDoc[] }
  | { configured: true; ok: false; reason: string };

type Named = { id: number; name: string };

function config() {
  const base = process.env.PAPERLESS_URL?.replace(/\/+$/, '');
  const token = process.env.PAPERLESS_TOKEN;
  return base && token ? { base, token } : null;
}

async function api<T>(cfg: { base: string; token: string }, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${cfg.base}${path}`, {
    ...init,
    headers: {
      Authorization: `Token ${cfg.token}`,
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Paperless ${res.status}`);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const tagNameFor = (userId: string) => `office-${userId.replace(/-/g, '').slice(0, 8)}`;

/** Geeft de Paperless-tag van deze gebruiker (en maakt hem aan als die nog niet bestaat). */
export async function ensurePaperlessTag(userId: string): Promise<{ tagId: number; tagName: string }> {
  const existing = await db
    .select({ tagId: paperlessTags.tagId, tagName: paperlessTags.tagName })
    .from(paperlessTags)
    .where(eq(paperlessTags.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0];

  const cfg = config();
  if (!cfg) throw new Error('Paperless niet geconfigureerd');

  const tagName = tagNameFor(userId);
  // Tag al in Paperless (bijv. door een eerdere run na een DB-restore)? Hergebruiken.
  const found = await api<{ results: Named[] }>(cfg, `/api/tags/?name=${encodeURIComponent(tagName)}&page_size=1`);
  let tagId = found.results[0]?.id;
  if (!tagId) {
    const created = await api<Named>(cfg, '/api/tags/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: tagName, matching_algorithm: 0 }),
    });
    tagId = created.id;
  }

  await db
    .insert(paperlessTags)
    .values({ userId, tagId, tagName })
    .onConflictDoNothing({ target: paperlessTags.userId });

  // Race met een parallelle eerste aanroep: lees de bestaande rij terug.
  const row = await db
    .select({ tagId: paperlessTags.tagId, tagName: paperlessTags.tagName })
    .from(paperlessTags)
    .where(eq(paperlessTags.userId, userId))
    .limit(1);
  return row[0] ?? { tagId, tagName };
}

export async function listArchive(query: string, page = 1, tagId?: number): Promise<PaperlessStatus> {
  const cfg = config();
  if (!cfg) return { configured: false };
  try {
    const params = new URLSearchParams({ page_size: '25', page: String(page), ordering: '-created' });
    if (query.trim()) params.set('title_content', query.trim().slice(0, 120));
    if (tagId) params.set('tags__id__in', String(tagId));
    const [docs, correspondents, types, tags] = await Promise.all([
      api<{ count: number; results: any[] }>(cfg, `/api/documents/?${params}`),
      api<{ results: Named[] }>(cfg, '/api/correspondents/?page_size=500'),
      api<{ results: Named[] }>(cfg, '/api/document_types/?page_size=500'),
      api<{ results: Named[] }>(cfg, '/api/tags/?page_size=500'),
    ]);
    const name = (list: Named[], id: number | null) => list.find((x) => x.id === id)?.name ?? null;
    return {
      configured: true,
      ok: true,
      total: docs.count,
      results: docs.results.map((d) => ({
        id: d.id,
        title: d.title,
        created: d.created,
        correspondent: name(correspondents.results, d.correspondent),
        documentType: name(types.results, d.document_type),
        tags: (d.tags as number[]).map((t) => name(tags.results, t)).filter((x): x is string => !!x),
      })),
    };
  } catch (error) {
    return { configured: true, ok: false, reason: error instanceof Error ? error.message : 'onbekende fout' };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type PaperlessTask = { task_id?: string; status?: string; result?: unknown };

async function taskState(
  cfg: { base: string; token: string },
  taskId: string,
): Promise<PaperlessTask | null> {
  // Paperless-ngx ≥2.x antwoordt met {count, results: [...]}; oudere builds met een kale array.
  const res = await api<{ results?: PaperlessTask[] } | PaperlessTask[]>(cfg, `/api/tasks/?task_id=${encodeURIComponent(taskId)}`);
  const rows = Array.isArray(res) ? res : (res.results ?? []);
  return rows.find((r) => r.task_id === taskId) ?? rows[0] ?? null;
}

function parseDocumentId(result: unknown): number | null {
  if (typeof result === 'string') {
    try {
      const parsed = JSON.parse(result) as Record<string, unknown>;
      const id = Number(parsed?.document_id ?? parsed?.documentId ?? parsed?.id);
      if (Number.isFinite(id)) return id;
    } catch {
      // geen JSON — val terug op regex hieronder
    }
    const match = /document(?:_|\s)?(?:id)?\D{0,10}(\d{1,10})/i.exec(result);
    if (match) return Number.parseInt(match[1], 10);
    const loose = /\b(\d{1,10})\b/.exec(result);
    if (loose) return Number.parseInt(loose[1], 10);
    return null;
  }
  if (result && typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    const id = Number(obj.document_id ?? obj.documentId ?? obj.id);
    if (Number.isFinite(id)) return id;
  }
  return null;
}

/** Laatst toegevoegd document in het archief van deze tag (plan B voor de document-id). */
async function latestTaggedDocumentId(cfg: { base: string; token: string }, tagId: number): Promise<number | null> {
  const docs = await api<{ results?: { id: number }[] }>(cfg, `/api/documents/?ordering=-added&page_size=1&tags__id__in=${tagId}`);
  return docs.results?.[0]?.id ?? null;
}

export type PaperlessDocumentIdResult =
  | { ok: true; documentId: number }
  | { ok: false; reason: string };

/** Wacht tot Paperless de consumptie-taak heeft afgerond en het document-ID heeft. */
async function waitForPaperlessDocumentId(
  cfg: { base: string; token: string },
  taskId: string,
  tagId: number,
): Promise<PaperlessDocumentIdResult> {
  const deadline = Date.now() + 75_000;
  while (Date.now() < deadline) {
    await sleep(2_000);
    let task: PaperlessTask | null = null;
    try {
      task = await taskState(cfg, taskId);
    } catch {
      continue; // tijdelijk onbereikbare tasks-API; opnieuw proberen tot de deadline
    }
    const status = (task?.status ?? '').toUpperCase();
    if (status === 'FAILURE' || status === 'REVOKED') {
      return { ok: false, reason: `paperless-task-${status.toLowerCase()}` };
    }
    if (status === 'SUCCESS') {
      const fromTask = parseDocumentId(task?.result);
      const documentId = fromTask ?? (await latestTaggedDocumentId(cfg, tagId));
      if (!documentId) return { ok: false, reason: 'paperless-no-document' };
      return { ok: true, documentId };
    }
  }
  return { ok: false, reason: 'timeout' };
}

/** Wacht op de Paperless-taak zodat een archiefupload pas succes meldt als het document er is. */
export async function waitForArchiveDocument(
  userId: string,
  taskId: string,
): Promise<PaperlessDocumentIdResult> {
  const cfg = config();
  if (!cfg) return { ok: false, reason: 'unconfigured' };
  try {
    const { tagId } = await ensurePaperlessTag(userId);
    return await waitForPaperlessDocumentId(cfg, taskId, tagId);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'onbekende fout' };
  }
}

/** Uploadt een bestand naar het persoonlijke archief en leest na OCR de volledige tekst uit. */
export async function ocrViaPaperless(
  userId: string,
  file: { name: string; type: string; buffer: Buffer },
): Promise<{ ok: true; text: string; documentId: number | null } | { ok: false; reason: string }> {
  const cfg = config();
  if (!cfg) return { ok: false, reason: 'unconfigured' };
  const { tagId } = await ensurePaperlessTag(userId);
  const uploaded = await uploadToArchive(userId, file);
  if (!uploaded.ok) return uploaded;

  const completed = await waitForPaperlessDocumentId(cfg, uploaded.taskId, tagId);
  if (!completed.ok) return completed;
  const doc = await api<{ content?: string }>(cfg, `/api/documents/${completed.documentId}/`);
  const text = (doc.content ?? '').replace(/\r/g, '').trim();
  if (!text) return { ok: false, reason: 'paperless-empty-content' };
  return { ok: true, text, documentId: completed.documentId };
}

/** Upload een document naar het persoonlijke archief van de gebruiker (komt in de klant-inbox/printruimte gebruikt).
 *  Paperless antwoordt met de UUID van de consumptie-taak; het document-ID volgt na OCR. */
export async function uploadToArchive(
  userId: string,
  file: { name: string; type: string; buffer: Buffer },
  title?: string,
): Promise<{ ok: true; taskId: string } | { ok: false; reason: string }> {
  const cfg = config();
  if (!cfg) return { ok: false, reason: 'unconfigured' };
  try {
    const { tagId } = await ensurePaperlessTag(userId);
    const form = new FormData();
    form.append('document', new Blob([new Uint8Array(file.buffer)], { type: file.type }), file.name);
    form.append('title', (title || file.name.replace(/\.[^.]+$/, '')).slice(0, 255));
    // Herhalen mag meerdere tags zetten; wij sturen er precies één (de persoonlijke tag).
    form.append('tags', String(tagId));
    const res = await fetch(`${cfg.base}/api/documents/post_document/`, {
      method: 'POST',
      headers: { Authorization: `Token ${cfg.token}` },
      body: form,
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) return { ok: false, reason: `paperless-${res.status}` };
    const taskId = (await res.text()).trim().replace(/^"|"$/g, '');
    return { ok: true, taskId };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'onbekende fout' };
  }
}
