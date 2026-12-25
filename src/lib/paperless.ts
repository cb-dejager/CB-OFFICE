// Server-only koppeling met Paperless-ngx (alleen-lezen archief).
// Het token staat uitsluitend in de serveromgeving (PAPERLESS_TOKEN) en verlaat de server nooit.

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

async function get<T>(base: string, token: string, path: string): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Paperless ${res.status}`);
  return (await res.json()) as T;
}

export async function listArchive(query: string, page = 1): Promise<PaperlessStatus> {
  const cfg = config();
  if (!cfg) return { configured: false };
  try {
    const params = new URLSearchParams({ page_size: '25', page: String(page), ordering: '-created' });
    if (query.trim()) params.set('title_content', query.trim().slice(0, 120));
    const [docs, correspondents, types, tags] = await Promise.all([
      get<{ count: number; results: any[] }>(cfg.base, cfg.token, `/api/documents/?${params}`),
      get<{ results: Named[] }>(cfg.base, cfg.token, '/api/correspondents/?page_size=500'),
      get<{ results: Named[] }>(cfg.base, cfg.token, '/api/document_types/?page_size=500'),
      get<{ results: Named[] }>(cfg.base, cfg.token, '/api/tags/?page_size=500'),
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
