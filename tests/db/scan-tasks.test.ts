import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { scanTasks } from '@/db/schema';
import {
  SCAN_TASK_TTL_MS,
  createScanTask,
  joinedText,
  readScanTask,
  runScanTask,
} from '@/lib/scan-tasks';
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

describe('scan tasks', () => {
  it('hands out a task that starts as pending', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 3);
    const view = await readScanTask(user.id, taskId);
    expect(view).toEqual({ ok: true, status: 'pending', pageCount: 3 });
  });

  it('records the recognised pages when the background run finishes', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 2);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1), page(2)]);
    });
    const view = await readScanTask(user.id, taskId);
    expect(view.ok).toBe(true);
    if (!view.ok || view.status !== 'done') throw new Error('expected a finished task');
    expect(view.failed).toEqual([]);
    expect(joinedText(view.pages)).toBe('pagina 1\n\npagina 2');
  }, 30000);

  it('keeps the pages that worked and marks only the broken one', async () => {
    const user = await createUser();
    fake.state.failUpload = 2;
    const taskId = await createScanTask(user.id, 3);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1), page(2), page(3)]);
    });
    const view = await readScanTask(user.id, taskId);
    if (!view.ok || view.status !== 'done') throw new Error('expected a finished task');
    expect(view.failed).toEqual([2]);
    expect(joinedText(view.pages)).toBe('pagina 1\n\npagina 3');
  }, 30000);

  it('marks the whole task failed when no page produced text', async () => {
    const user = await createUser();
    fake.state.failUpload = 1;
    const taskId = await createScanTask(user.id, 1);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1)]);
    });
    const view = await readScanTask(user.id, taskId);
    expect(view).toEqual({ ok: true, status: 'failed', reason: 'paperless-task-failure' });
  }, 30000);

  it('never shows a task to another user', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const taskId = await createScanTask(alice.id, 1);
    expect(await readScanTask(bob.id, taskId)).toEqual({ ok: false, reason: 'not-found' });
    expect((await readScanTask(alice.id, 'geen-uuid')).ok).toBe(false);
  });

  it('sweeps tasks older than an hour when a new one is created', async () => {
    const user = await createUser();
    const stale = await createScanTask(user.id, 1);
    await db
      .update(scanTasks)
      .set({ createdAt: new Date(Date.now() - SCAN_TASK_TTL_MS - 1000) })
      .where(eq(scanTasks.id, stale));
    const fresh = await createScanTask(user.id, 1);
    expect(await readScanTask(user.id, stale)).toEqual({ ok: false, reason: 'not-found' });
    expect((await readScanTask(user.id, fresh)).ok).toBe(true);
  });

  it('stores the failure instead of throwing when the run cannot even start', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 1);
    // No Paperless configured: every page fails with 'unconfigured'.
    await withEnv({ PAPERLESS_URL: '', PAPERLESS_TOKEN: '' }, async () => {
      await runScanTask(taskId, user.id, [page(1)]);
    });
    expect(await readScanTask(user.id, taskId)).toEqual({
      ok: true,
      status: 'failed',
      reason: 'unconfigured',
    });
  }, 30000);
});
