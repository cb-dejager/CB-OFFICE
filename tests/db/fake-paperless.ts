import { createServer, type Server } from 'node:http';

/**
 * A fake Paperless-ngx for the scanner tests. Every upload is numbered: post_document
 * n becomes task-n, which consumes into document 1000+n with text "pagina n". That
 * makes the order of the pages, and their overlap, visible from the outside.
 */
export const FAKE_TAG_ID = 7;
export const documentIdFor = (upload: number) => 1000 + upload;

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
  };
  url: string;
  close: () => Promise<void>;
};

function uploadNumber(taskId: string): number {
  const match = /^task-(\d+)$/.exec(taskId);
  return match ? Number(match[1]) : 0;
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
    ...overrides,
  };

  const server: Server = createServer((req, res) => {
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
            result: failed ? 'Error while consuming document' : JSON.stringify({ document_id: documentIdFor(n) }),
          },
        ],
      });
    }
    const doc = /^\/api\/documents\/(\d+)\/$/.exec(url.pathname);
    if (doc) {
      const id = Number(doc[1]);
      return json({ id, content: state.textFor(id - 1000), tags: [FAKE_TAG_ID] });
    }
    if (url.pathname === '/api/tags/' && req.method === 'GET') return json({ results: [] });
    if (url.pathname === '/api/tags/' && req.method === 'POST') return json({ id: FAKE_TAG_ID, name: 'office-test' });
    if (url.pathname === '/api/documents/' && req.method === 'GET') return json({ count: 0, results: [] });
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
}
