import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '@/db';
import { recognizeScanPages } from '@/lib/scan-ocr';
import { createUser, prepareTestDatabase, truncateAll, withEnv } from './support';
import { resetFakePaperless, startFakePaperless, type FakePaperless } from './fake-paperless';

let fake: FakePaperless;

beforeAll(async () => {
  await prepareTestDatabase();
  fake = await startFakePaperless();
}, 30000);

beforeEach(async () => {
  await truncateAll();
  resetFakePaperless(fake);
});
afterAll(async () => {
  await fake.close();
  await pool.end();
});

const env = () => ({ PAPERLESS_URL: fake.url, PAPERLESS_TOKEN: 'test-token' });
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
    expect(fake.state.uploads).toBe(3);
  }, 30000);

  it('runs several pages at the same time, but never more than the limit', async () => {
    const user = await createUser();
    // Hold every upload briefly so overlapping requests actually overlap.
    fake.state.holdMs = 400;
    await withEnv(env(), async () => {
      const result = await recognizeScanPages(user.id, [page(1), page(2), page(3), page(4)], {
        concurrency: 2,
      });
      expect(result.failed).toEqual([]);
    });
    expect(fake.state.maxInFlight).toBe(2);
    expect(fake.state.uploads).toBe(4);
  }, 30000);

  it('returns the pages that worked instead of throwing away the whole scan', async () => {
    const user = await createUser();
    fake.state.failUpload = 2;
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
    expect(fake.state.uploads).toBe(1);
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
    expect(fake.state.uploads).toBe(1);
  }, 30000);
});
