import { readFileSync } from "node:fs";

/**
 * Server-only read-only Paperless-ngx archive client.
 * Reads PAPERLESS_URL / PAPERLESS_TOKEN (matching release/next) and falls back
 * to PAPERLESS_UPLOAD_URL / PAPERLESS_UPLOAD_TOKEN(_FILE) when already set.
 * Tokens never leave the server.
 */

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
  | { configured: true; ok: true; total: number; page: number; pageSize: number; results: PaperlessDoc[] }
  | { configured: true; ok: false; reason: string };

export interface PaperlessArchiveConfig {
  base: string;
  token: string;
}

type Named = { id: number; name: string };
type RawDoc = {
  id: number;
  title: string;
  created: string;
  correspondent: number | null;
  document_type: number | null;
  tags?: number[];
};

type ReadFile = (path: string) => string;

export const ARCHIVE_PAGE_SIZE = 25;

export function paperlessArchiveConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
  readFile: ReadFile = (path) => readFileSync(path, "utf8"),
): PaperlessArchiveConfig | null {
  const rawBase = env.PAPERLESS_URL?.trim() || env.PAPERLESS_UPLOAD_URL?.trim() || "";
  if (!rawBase) return null;

  let token = env.PAPERLESS_TOKEN?.trim() || env.PAPERLESS_UPLOAD_TOKEN?.trim() || "";
  if (!token && env.PAPERLESS_UPLOAD_TOKEN_FILE) {
    try {
      token = readFile(env.PAPERLESS_UPLOAD_TOKEN_FILE).trim();
    } catch {
      token = "";
    }
  }
  if (!token) return null;

  return { base: rawBase.replace(/\/+$/, ""), token };
}

async function paperlessGet<T>(
  cfg: PaperlessArchiveConfig,
  path: string,
  fetcher: typeof fetch,
): Promise<T> {
  const res = await fetcher(`${cfg.base}${path}`, {
    headers: { Authorization: `Token ${cfg.token}`, Accept: "application/json" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`paperless_http_${res.status}`);
  return (await res.json()) as T;
}

export async function listArchive(
  query: string,
  page = 1,
  options?: {
    env?: Record<string, string | undefined>;
    readFile?: ReadFile;
    fetcher?: typeof fetch;
  },
): Promise<PaperlessStatus> {
  const cfg = paperlessArchiveConfigFromEnv(options?.env, options?.readFile);
  if (!cfg) return { configured: false };
  const fetcher = options?.fetcher ?? fetch;
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;

  try {
    const params = new URLSearchParams({
      page_size: String(ARCHIVE_PAGE_SIZE),
      page: String(safePage),
      ordering: "-created",
    });
    const trimmed = query.trim().slice(0, 120);
    if (trimmed) params.set("title_content", trimmed);

    const [docs, correspondents, types, tags] = await Promise.all([
      paperlessGet<{ count: number; results: RawDoc[] }>(cfg, `/api/documents/?${params}`, fetcher),
      paperlessGet<{ results: Named[] }>(cfg, "/api/correspondents/?page_size=500", fetcher),
      paperlessGet<{ results: Named[] }>(cfg, "/api/document_types/?page_size=500", fetcher),
      paperlessGet<{ results: Named[] }>(cfg, "/api/tags/?page_size=500", fetcher),
    ]);

    const nameOf = (list: Named[], id: number | null) =>
      id === null ? null : list.find((item) => item.id === id)?.name ?? null;

    return {
      configured: true,
      ok: true,
      total: docs.count,
      page: safePage,
      pageSize: ARCHIVE_PAGE_SIZE,
      results: (docs.results ?? []).map((doc) => ({
        id: doc.id,
        title: doc.title,
        created: doc.created,
        correspondent: nameOf(correspondents.results ?? [], doc.correspondent),
        documentType: nameOf(types.results ?? [], doc.document_type),
        tags: (doc.tags ?? [])
          .map((tagId) => nameOf(tags.results ?? [], tagId))
          .filter((value): value is string => Boolean(value)),
      })),
    };
  } catch (error) {
    return {
      configured: true,
      ok: false,
      reason: error instanceof Error ? error.message : "unknown",
    };
  }
}
