import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '@/db';
import { archiveDocument, recognizeArchivedPage } from '@/lib/archive';
import { createUser, prepareTestDatabase, truncateAll, withEnv } from './support';

/**
 * A stand-in for Paperless-ngx: enough of the API to drive the real upload path.
 * The point of the test is that a retried upload must not create a second
 * document, so the fake counts how often post_document is actually called.
 */
type State = { uploads: number; taskStatus: 'SUCCESS' | 'FAILURE'; tagsSent: number[][] };

const TAG_ID = 5;

function paperless(state: State): Server {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const json = (body: unknown) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'POST' && url.pathname === '/api/documents/post_document/') {
      state.uploads += 1;
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        // Which tags did this upload carry? The scan path must send the
        // temporary tag as well, or its pages would land in the archive.
        const body = Buffer.concat(chunks).toString('latin1');
        state.tagsSent.push([...body.matchAll(/name="tags"\r\n\r\n(\d+)/g)].map((m) => Number(m[1])));
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('"task-1"');
      });
      return;
    }
    if (url.pathname === '/api/tasks/') {
      return json({
        results: [
          {
            task_id: 'task-1',
            status: state.taskStatus,
            result:
              state.taskStatus === 'SUCCESS'
                ? JSON.stringify({ document_id: 11 })
                : 'Error while consuming document',
          },
        ],
      });
    }
    if (url.pathname === '/api/documents/11/') {
      return json({ id: 11, content: 'Hallo wereld uit het archief', tags: [TAG_ID] });
    }
    // A document tagged for somebody else: content must never come back.
    if (url.pathname === '/api/documents/999/') {
      return json({ id: 999, content: 'Brief van iemand anders', tags: [TAG_ID + 1] });
    }
    if (url.pathname === '/api/tags/' && req.method === 'GET') return json({ results: [] });
    if (url.pathname === '/api/tags/' && req.method === 'POST') return json({ id: TAG_ID, name: 'office-test' });
    if (url.pathname === '/api/documents/' && req.method === 'GET') return json({ count: 0, results: [] });
    res.writeHead(404).end();
  });
}

let server: Server;
let state: State;
let base: string;

beforeAll(async () => {
  await prepareTestDatabase();
  state = { uploads: 0, taskStatus: 'SUCCESS', tagsSent: [] };
  server = paperless(state);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
}, 30000);

beforeEach(truncateAll);
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

beforeEach(() => {
  state.tagsSent = [];
});

const paperlessEnv = () => ({ PAPERLESS_URL: base, PAPERLESS_TOKEN: 'test-token' });
const file = { name: 'brief.pdf', type: 'application/pdf', buffer: Buffer.from('%PDF-1.4 beste meneer') };

describe('archiving through Paperless', () => {
  it('uploads once and reports the created document', async () => {
    const user = await createUser();
    state.uploads = 0;
    await withEnv(paperlessEnv(), async () => {
      const result = await archiveDocument(user.id, file);
      expect(result).toEqual({ ok: true, documentId: 11, deduped: false });
    });
    expect(state.uploads).toBe(1);
  }, 30000);

  it('does not create a second archive document when the upload is retried', async () => {
    const user = await createUser();
    state.uploads = 0;
    await withEnv(paperlessEnv(), async () => {
      const first = await archiveDocument(user.id, file);
      // Exactly the retry a client sends after a gateway timeout on the first call.
      const second = await archiveDocument(user.id, file);
      expect(first).toMatchObject({ ok: true, documentId: 11, deduped: false });
      expect(second).toMatchObject({ ok: true, documentId: 11, deduped: true });
    });
    expect(state.uploads).toBe(1);
  }, 30000);

  it('recognises a scan in a temporary document instead of the archive', async () => {
    const user = await createUser();
    state.uploads = 0;
    await withEnv(paperlessEnv(), async () => {
      const result = await recognizeArchivedPage(user.id, file);
      expect(result).toMatchObject({ ok: true, text: 'Hallo wereld uit het archief' });
    });
    // Twee tags: de persoonlijke (voor de isolatie) en de tijdelijke (#81).
    expect(state.tagsSent).toEqual([[TAG_ID, TAG_ID]]);
  }, 30000);

  it('lets a failed consumption be retried as a new upload', async () => {
    const user = await createUser();
    state.uploads = 0;
    state.taskStatus = 'FAILURE';
    await withEnv(paperlessEnv(), async () => {
      const failed = await archiveDocument(user.id, file);
      expect(failed).toMatchObject({ ok: false, reason: 'paperless-task-failure' });
      state.taskStatus = 'SUCCESS';
      const retried = await archiveDocument(user.id, file);
      expect(retried).toMatchObject({ ok: true, documentId: 11, deduped: false });
    });
    expect(state.uploads).toBe(2);
  }, 30000);

  it('refuses to return text for a document outside the user archive', async () => {
    const user = await createUser();
    await withEnv(paperlessEnv(), async () => {
      const { archiveText } = await import('@/lib/paperless');
      // Document 999 wears another user's tag in the fake.
      const foreign = await archiveText(user.id, 999);
      expect(foreign).toEqual({ ok: false, reason: 'paperless-foreign-document' });
      // The user's own document is still readable.
      const own = await archiveText(user.id, 11);
      expect(own).toEqual({ ok: true, text: 'Hallo wereld uit het archief' });
    });
  }, 30000);
});
