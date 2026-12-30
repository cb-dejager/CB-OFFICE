import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { scanTasks } from '@/db/schema';
import {
  SCAN_TASK_TTL_MS,
  createScanTask,
  discardScanTask,
  joinedText,
  keepScanTask,
  purgeExpiredScans,
  readScanTask,
  runScanTask,
} from '@/lib/scan-tasks';
import { deleteArchivedDocuments, keepArchivedDocuments, listArchive } from '@/lib/paperless';
import { createUser, prepareTestDatabase, truncateAll, withEnv } from './support';
import {
  FAKE_TEMP_TAG_ID,
  FAKE_USER_TAG_ID,
  resetFakePaperless,
  startFakePaperless,
  type FakePaperless,
} from './fake-paperless';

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

  it('never leaves the recognised pages in the archive', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 2);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1), page(2)]);
      const archived = await listArchive('', 1, FAKE_USER_TAG_ID);
      expect(archived).toMatchObject({ configured: true, ok: true, total: 0 });
    });
    expect(fake.state.documents.size).toBe(2);
    for (const document of fake.state.documents.values()) {
      expect(document.tags).toContain(FAKE_TEMP_TAG_ID);
    }
  }, 30000);

  it('keeps the pages in the archive when the user asks for that', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 2);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1), page(2)]);
      const outcome = await keepScanTask(user.id, taskId);
      // De volgorde waarin de pagina's bij Paperless aankomen ligt niet vast.
      expect(outcome.ok && [...outcome.documents].sort()).toEqual([1001, 1002]);
      expect(outcome.ok && outcome.skipped).toEqual([]);
      const archived = await listArchive('', 1, FAKE_USER_TAG_ID);
      expect(archived).toMatchObject({ configured: true, ok: true, total: 2 });
    });
    expect([...(fake.state.documents.values())].map((doc) => doc.tags)).toEqual([
      [FAKE_USER_TAG_ID],
      [FAKE_USER_TAG_ID],
    ]);
    expect(fake.state.deleted).toEqual([]);
    // Bewaard betekent niet dat de rij blijft liggen; de tekst verdwijnt alsnog.
    await withEnv(env(), async () => {
      await purgeExpiredScans(Date.now() + SCAN_TASK_TTL_MS + 1000);
    });
    expect(await readScanTask(user.id, taskId)).toEqual({ ok: false, reason: 'not-found' });
    expect(fake.state.documents.size).toBe(2);
  }, 30000);

  it('deletes the temporary documents and the text when the user discards', async () => {
    const user = await createUser();
    const taskId = await createScanTask(user.id, 2);
    await withEnv(env(), async () => {
      await runScanTask(taskId, user.id, [page(1), page(2)]);
      const outcome = await discardScanTask(user.id, taskId);
      expect(outcome.ok && [...outcome.documents].sort()).toEqual([1001, 1002]);
      expect(outcome.ok && outcome.skipped).toEqual([]);
    });
    expect([...fake.state.deleted].sort()).toEqual([1001, 1002]);
    expect(await readScanTask(user.id, taskId)).toEqual({ ok: false, reason: 'not-found' });
  }, 30000);

  it('purges expired tasks with their temporary documents, but not kept ones', async () => {
    const user = await createUser();
    const expired = await createScanTask(user.id, 2);
    const kept = await createScanTask(user.id, 1);
    const fresh = await createScanTask(user.id, 1);
    await withEnv(env(), async () => {
      await runScanTask(expired, user.id, [page(1), page(2)]);
      await runScanTask(kept, user.id, [page(3)]);
      await keepScanTask(user.id, kept);
    });
    await db
      .update(scanTasks)
      .set({ createdAt: new Date(Date.now() - SCAN_TASK_TTL_MS - 1000) })
      .where(eq(scanTasks.id, expired));
    await db
      .update(scanTasks)
      .set({ createdAt: new Date(Date.now() - SCAN_TASK_TTL_MS - 1000) })
      .where(eq(scanTasks.id, kept));

    const outcome = await withEnv(env(), () => purgeExpiredScans());
    expect(outcome).toEqual({ rows: 2, documents: 2 });
    expect([...fake.state.deleted].sort()).toEqual([1001, 1002]);
    expect([...fake.state.documents.keys()]).toEqual([1003]);
    expect(await readScanTask(user.id, expired)).toEqual({ ok: false, reason: 'not-found' });
    expect(await readScanTask(user.id, kept)).toEqual({ ok: false, reason: 'not-found' });
    expect((await readScanTask(user.id, fresh)).ok).toBe(true);
  }, 30000);

  it('leaves a task alone when its documents cannot be deleted yet', async () => {
    const user = await createUser();
    const stale = await createScanTask(user.id, 1);
    await withEnv(env(), async () => {
      await runScanTask(stale, user.id, [page(1)]);
    });
    await db
      .update(scanTasks)
      .set({ createdAt: new Date(Date.now() - SCAN_TASK_TTL_MS - 1000) })
      .where(eq(scanTasks.id, stale));

    // Paperless even weg: dan blijft de rij staan zodat de volgende ronde het
    // opnieuw probeert — een document mag niet stilzwijgend achterblijven.
    await withEnv({ PAPERLESS_URL: '', PAPERLESS_TOKEN: '' }, async () => {
      expect(await purgeExpiredScans()).toEqual({ rows: 0, documents: 0 });
    });
    expect((await readScanTask(user.id, stale)).ok).toBe(true);

    expect(await withEnv(env(), () => purgeExpiredScans())).toEqual({ rows: 1, documents: 1 });
    expect(fake.state.deleted).toEqual([1001]);
  }, 30000);

  it('refuses to keep or discard a task of somebody else', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const taskId = await createScanTask(alice.id, 1);
    expect(await keepScanTask(bob.id, taskId)).toEqual({ ok: false, reason: 'not-found' });
    expect(await discardScanTask(bob.id, taskId)).toEqual({ ok: false, reason: 'not-found' });
    expect(await keepScanTask(alice.id, 'geen-uuid')).toEqual({ ok: false, reason: 'not-found' });
    expect((await readScanTask(alice.id, taskId)).ok).toBe(true);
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

describe('temporary scan documents', () => {
  it('never deletes or keeps a document outside the user archive', async () => {
    const user = await createUser();
    // A document of somebody else: only the other user's tag, no temporary tag.
    fake.state.documents.set(9001, { id: 9001, title: 'brief', content: 'geheim', tags: [999] });
    await withEnv(env(), async () => {
      expect(await deleteArchivedDocuments(user.id, [9001])).toEqual({ done: [], skipped: [9001] });
      expect(await keepArchivedDocuments(user.id, [9001])).toEqual({ done: [], skipped: [9001] });
    });
    expect(fake.state.documents.get(9001)?.tags).toEqual([999]);
    expect(fake.state.deleted).toEqual([]);
  }, 30000);
});
