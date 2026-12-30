import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '@/db';
import { recognizeScanPages } from '@/lib/scan-ocr';
import { createUser, prepareTestDatabase, truncateAll, withEnv } from './support';

/**
 * A fake Paperless that numbers every upload: post_document n becomes task-n,
 * which consumes into document 1000+n with text "pagina n". That makes it possible
 * to see both the order and the overlap of the pages the scanner sends.
 */
type State = {
  uploads: number;
  inFlight: number;
  maxInFlight: number;
  /** 1-based upload number whose task should fail. */
  failUpload: number | null;
  holdMs: number;
};

const TAG_ID = 7;
const state: State = { uploads: 0, inFlight: 0, maxInFlight: 0, failUpload: null, holdMs: 0 };

function uploadNumber(taskId: string): number {
  const match = /^task-(\d+)$/.exec(taskId);
  return match ? Number(match[1]) : 0;
}

function paperless(): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const json = (body: unknown) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'POST' && url.pathname === '/api/documents/post_document/') {
      state.uploads += 1;
      const mine = state.uploads;
      state.inFlight += 1;
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
      req.resume();
      req.on('end', () => {
        setTimeout(() => {
          state.inFlight -= 1;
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
            result: failed ? 'Error while consuming document' : JSON.stringify({ document_id: 1000 + n }),
          },
        ],
      });
    }
    const doc = /^\/api\/documents\/(\d+)\/$/.exec(url.pathname);
    if (doc) {
      const id = Number(doc[1]);
      return json({ id, content: `pagina ${id - 1000}`, tags: [TAG_ID] });
    }
    if (url.pathname === '/api/tags/' && req.method === 'GET') return json({ results: [] });
    if (url.pathname === '/api/tags/' && req.method === 'POST') return json({ id: TAG_ID, name: 'office-test' });
    if (url.pathname === '/api/documents/' && req.method === 'GET') return json({ count: 0, results: [] });
    res.writeHead(404).end();
  });
}

let server: Server;
let base: string;

beforeAll(async () => {
  await prepareTestDatabase();
  server = paperless();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
}, 30000);

beforeEach(async () => {
  await truncateAll();
  state.uploads = 0;
  state.inFlight = 0;
  state.maxInFlight = 0;
  state.failUpload = null;
  state.holdMs = 0;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

const env = () => ({ PAPERLESS_URL: base, PAPERLESS_TOKEN: 'test-token' });
const page = (n: number) => ({
  name: `scan-${n}.jpg`,
  type: 'image/jpeg',
  buffer: Buffer.from(`pagina-inhoud-${n}`),
});

describe('recognizing scan pages', () => {
  it('keeps the pages in order when it handles them one at a time', async () => {
    const user = await createUser();
    await withEnv(env(), async () => {
      const result = await recognizeScanPages(user.id, [page(1), page(2), page(3)], { concurrency: 1 });
      expect(result.failed).toEqual([]);
      expect(result.pages.map((p) => (p.ok ? p.text : null))).toEqual(['pagina 1', 'pagina 2', 'pagina 3']);
      expect(result.pages.map((p) => p.page)).toEqual([1, 2, 3]);
    });
    expect(state.uploads).toBe(3);
  }, 30000);

  it('runs several pages at the same time, but never more than the limit', async () => {
    const user = await createUser();
    // Hold every upload briefly so overlapping requests actually overlap.
    state.holdMs = 400;
    await withEnv(env(), async () => {
      const result = await recognizeScanPages(user.id, [page(1), page(2), page(3), page(4)], {
        concurrency: 2,
      });
      expect(result.failed).toEqual([]);
    });
    expect(state.maxInFlight).toBe(2);
    expect(state.uploads).toBe(4);
  }, 30000);

  it('returns the pages that worked instead of throwing away the whole scan', async () => {
    const user = await createUser();
    state.failUpload = 2;
    await withEnv(env(), async () => {
      const result = await recognizeScanPages(user.id, [page(1), page(2), page(3)], { concurrency: 1 });
      expect(result.failed).toEqual([2]);
      expect(result.pages[0]).toMatchObject({ page: 1, ok: true, text: 'pagina 1' });
      expect(result.pages[1]).toEqual({ page: 2, ok: false, reason: 'paperless-task-failure' });
      expect(result.pages[2]).toMatchObject({ page: 3, ok: true, text: 'pagina 3' });
    });
  }, 30000);

  it('starts no new pages once the time budget is gone', async () => {
    const user = await createUser();
    await withEnv(env(), async () => {
      // Every page costs at least one two-second poll, so a 50 ms budget is gone
      // after the first page and the remaining ones are handed to the client.
      const result = await recognizeScanPages(user.id, [page(1), page(2), page(3)], {
        concurrency: 1,
        budgetMs: 50,
      });
      expect(result.pages[0]).toMatchObject({ page: 1, ok: true });
      expect(result.failed).toEqual([2, 3]);
      expect(result.pages[1]).toEqual({ page: 2, ok: false, reason: 'budget' });
    });
    expect(state.uploads).toBe(1);
  }, 30000);

  it('archives a repeated page once and reports it as deduped', async () => {
    const user = await createUser();
    await withEnv(env(), async () => {
      const same = page(1);
      const result = await recognizeScanPages(user.id, [same, same], { concurrency: 1 });
      expect(result.failed).toEqual([]);
      expect(result.pages[0]).toMatchObject({ ok: true, deduped: false, documentId: 1001 });
      expect(result.pages[1]).toMatchObject({ ok: true, deduped: true, documentId: 1001 });
    });
    expect(state.uploads).toBe(1);
  }, 30000);
});
