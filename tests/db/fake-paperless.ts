import { createServer, type Server } from 'node:http';

/**
 * A fake Paperless-ngx for the scanner and archive tests.
 *
 * Every upload is numbered: post_document n becomes task-n, which consumes into
 * document 1000+n with text "pagina n". That makes the order of the pages, and
 * their overlap, visible from the outside. Tags, deletions and edits are kept in
 * memory too, so a test can check what is left in the archive — which is the whole
 * point of the temporary-scan rules (#81).
 */
export const FAKE_USER_TAG_ID = 7;
export const FAKE_TEMP_TAG_ID = 8;
export const TEMPORARY_TAG = 'office-scan-tijdelijk';
export const documentIdFor = (upload: number) => 1000 + upload;

export type FakeDocument = { id: number; title: string; content: string; tags: number[] };

export type FakePaperless = {
  state: {
    uploads: number;
    inFlight: number;
    maxInFlight: number;
    /** 1-based upload number whose task should fail. */
    failUpload: number | null;
    /** Milliseconds to hold each upload, so parallel requests actually overlap. */
    holdMs: number;
    /** Page text for an upload that did not fail. */
    textFor: (upload: number) => string;
    /** Pretend the OCR produced nothing, to exercise the empty-document path. */
    emptyText: boolean;
    /** Documents that exist right now, by id. */
    documents: Map<number, FakeDocument>;
    /** Tags that exist right now, by id. */
    tags: Map<number, string>;
    /** Ids of documents that were deleted, in order. */
    deleted: number[];
    /** Tags each upload was sent with, in upload order. */
    uploadTags: number[][];
  };
  url: string;
  close: () => Promise<void>;
};

function uploadNumber(taskId: string): number {
  const match = /^task-(\d+)$/.exec(taskId);
  return match ? Number(match[1]) : 0;
}

/**
 * The text the OCR would produce. It comes from the uploaded bytes, not from the
 * upload counter: with several pages in flight the order in which their requests
 * reach this fake is not fixed, and a fake that mixed that up would blame the
 * wrong page for a mismatch.
 */
function textOfMultipart(body: Buffer, fallback: string): string {
  const match = /pagina-inhoud-(\d+)/.exec(body.toString('latin1'));
  return match ? `pagina ${match[1]}` : fallback;
}

/** The `tags` fields of a multipart upload body, without pulling in a parser. */
function tagsOfMultipart(body: Buffer): number[] {
  const text = body.toString('latin1');
  const ids = [...text.matchAll(/name="tags"\r\n\r\n(\d+)/g)].map((match) => Number(match[1]));
  return ids;
}

export async function startFakePaperless(
  overrides: Partial<FakePaperless['state']> = {},
): Promise<FakePaperless> {
  const state: FakePaperless['state'] = {
    uploads: 0,
    inFlight: 0,
    maxInFlight: 0,
    failUpload: null,
    holdMs: 0,
    textFor: (upload) => `pagina ${upload}`,
    emptyText: false,
    documents: new Map(),
    tags: new Map(),
    deleted: [],
    uploadTags: [],
    ...overrides,
  };

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const json = (body: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const nameOf = (id: number) => state.tags.get(id) ?? null;

    if (req.method === 'POST' && url.pathname === '/api/documents/post_document/') {
      state.uploads += 1;
      const mine = state.uploads;
      state.inFlight += 1;
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const tags = tagsOfMultipart(body);
        state.uploadTags.push(tags);
        setTimeout(() => {
          state.inFlight -= 1;
          // A failed upload still numbers the upload, so tasks stay predictable.
          if (state.failUpload !== mine) {
            const id = documentIdFor(mine);
            state.documents.set(id, {
              id,
              title: `scan-${mine}`,
              content: state.emptyText ? '' : textOfMultipart(body, state.textFor(mine)),
              tags,
            });
          }
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end(`"task-${mine}"`);
        }, state.holdMs);
      });
      return;
    }
    if (url.pathname === '/api/tasks/') {
      const n = uploadNumber(url.searchParams.get('task_id') ?? '');
      const failed = state.failUpload === n;
      return json({
        results: [
          {
            task_id: `task-${n}`,
            status: failed ? 'FAILURE' : 'SUCCESS',
            result: failed ? 'Error while consuming document' : JSON.stringify({ document_id: documentIdFor(n) }),
          },
        ],
      });
    }
    if (url.pathname === '/api/documents/' && req.method === 'GET') {
      const within = url.searchParams.get('tags__id__in');
      const without = url.searchParams.get('tags__id__none');
      const tags = [...state.documents.values()]
        .filter((doc) => !within || doc.tags.includes(Number(within)))
        .filter((doc) => !without || !doc.tags.includes(Number(without)))
        .sort((a, b) => b.id - a.id);
      return json({
        count: tags.length,
        results: tags.map((doc) => ({
          id: doc.id,
          title: doc.title,
          created: '2026-01-01',
          correspondent: null,
          document_type: null,
          tags: doc.tags,
        })),
      });
    }
    const doc = /^\/api\/documents\/(\d+)\/$/.exec(url.pathname);
    if (doc) {
      const id = Number(doc[1]);
      const stored = state.documents.get(id);
      if (!stored) return json({ detail: 'Not found.' }, 404);
      if (req.method === 'DELETE') {
        state.documents.delete(id);
        state.deleted.push(id);
        res.writeHead(204).end();
        return;
      }
      if (req.method === 'PATCH') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const patch = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
            tags?: number[];
            title?: string;
          };
          if (Array.isArray(patch.tags)) stored.tags = patch.tags;
          if (typeof patch.title === 'string') stored.title = patch.title;
          json({ id, tags: stored.tags, content: stored.content });
        });
        return;
      }
      return json({ id, content: stored.content, tags: stored.tags });
    }
    if (url.pathname === '/api/tags/' && req.method === 'GET') {
      const wanted = url.searchParams.get('name');
      const results = [...state.tags.entries()]
        .filter(([, name]) => !wanted || name === wanted)
        .map(([id, name]) => ({ id, name }));
      return json({ results });
    }
    if (url.pathname === '/api/tags/' && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { name?: string };
        const name = body.name ?? 'tag';
        const existing = [...state.tags.entries()].find(([, known]) => known === name);
        if (existing) return json({ id: existing[0], name });
        // The temporary tag has a fixed id so tests can name it; every user tag
        // gets its own, like the real Paperless does.
        let id = FAKE_TEMP_TAG_ID;
        if (name !== TEMPORARY_TAG) {
          id = FAKE_USER_TAG_ID;
          while (state.tags.has(id)) id += 1;
          if (id === FAKE_TEMP_TAG_ID) id += 1;
        }
        state.tags.set(id, name);
        json({ id, name });
      });
      return;
    }
    if (url.pathname === '/api/correspondents/' || url.pathname === '/api/document_types/') {
      return json({ results: [] });
    }
    if (url.pathname === '/api/tags/' && req.method === 'GET') return json({ results: [] });
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

  return {
    state,
    url,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Reset the counters between tests without restarting the server. */
export function resetFakePaperless(fake: FakePaperless): void {
  fake.state.uploads = 0;
  fake.state.inFlight = 0;
  fake.state.maxInFlight = 0;
  fake.state.failUpload = null;
  fake.state.holdMs = 0;
  fake.state.textFor = (upload) => `pagina ${upload}`;
  fake.state.emptyText = false;
  fake.state.documents.clear();
  fake.state.tags.clear();
  fake.state.deleted = [];
  fake.state.uploadTags = [];
}
