import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { archiveUploads } from '@/db/schema';
import {
  RETRY_WINDOW_MS,
  archiveChecksum,
  completeArchiveUpload,
  failArchiveUpload,
  rememberArchiveTask,
  reserveArchiveUpload,
} from '@/lib/archive-uploads';
import { createUser, prepareTestDatabase, truncateAll } from './support';

beforeAll(async () => {
  await prepareTestDatabase();
});
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

const bytes = Buffer.from('%PDF-1.4 een brief');
const otherBytes = Buffer.from('%PDF-1.4 een andere brief');

async function rows(userId: string) {
  return db.select().from(archiveUploads).where(eq(archiveUploads.userId, userId));
}

describe('archive upload dedupe', () => {
  it('claims a fresh upload and remembers the Paperless task', async () => {
    const user = await createUser();
    const checksum = archiveChecksum(bytes);

    const first = await reserveArchiveUpload(user.id, checksum);
    expect(first.state).toBe('new');
    await rememberArchiveTask(first.id, 'task-1');

    // A retry while Paperless is still busy has to wait on the same task.
    const second = await reserveArchiveUpload(user.id, checksum);
    expect(second).toEqual({ state: 'pending', id: first.id, taskId: 'task-1' });
  });

  it('returns the same document for the same bytes instead of archiving twice', async () => {
    const user = await createUser();
    const checksum = archiveChecksum(bytes);
    const first = await reserveArchiveUpload(user.id, checksum);
    await rememberArchiveTask(first.id, 'task-1');
    await completeArchiveUpload(first.id, 4242);

    const again = await reserveArchiveUpload(user.id, checksum);
    expect(again).toEqual({ state: 'done', id: first.id, documentId: 4242 });
    expect(await rows(user.id)).toHaveLength(1);
  });

  it('treats a deliberate re-upload after the window as a new document', async () => {
    const user = await createUser();
    const checksum = archiveChecksum(bytes);
    const first = await reserveArchiveUpload(user.id, checksum);
    await rememberArchiveTask(first.id, 'task-1');
    await completeArchiveUpload(first.id, 4242);

    const later = new Date(Date.now() + RETRY_WINDOW_MS + 1000);
    const again = await reserveArchiveUpload(user.id, checksum, later);
    expect(again).toEqual({ state: 'new', id: first.id });
    const [row] = await rows(user.id);
    expect(row.status).toBe('pending');
    expect(row.documentId).toBeNull();
    expect(row.taskId).toBeNull();
  });

  it('lets a retry start over after a failed attempt', async () => {
    const user = await createUser();
    const checksum = archiveChecksum(bytes);
    const first = await reserveArchiveUpload(user.id, checksum);
    await rememberArchiveTask(first.id, 'task-1');
    await failArchiveUpload(first.id, 'paperless-task-failure');

    const again = await reserveArchiveUpload(user.id, checksum);
    expect(again).toEqual({ state: 'new', id: first.id });
    expect(await rows(user.id)).toHaveLength(1);
  });

  it('takes over a claim whose upload never produced a task id', async () => {
    const user = await createUser();
    const checksum = archiveChecksum(bytes);
    const first = await reserveArchiveUpload(user.id, checksum);
    // No rememberArchiveTask: the request died between claiming and uploading.
    const again = await reserveArchiveUpload(user.id, checksum);
    expect(again).toEqual({ state: 'new', id: first.id });
  });

  it('keeps two users with identical documents apart', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const checksum = archiveChecksum(bytes);
    const a = await reserveArchiveUpload(alice.id, checksum);
    const b = await reserveArchiveUpload(bob.id, checksum);
    expect(a.state).toBe('new');
    expect(b.state).toBe('new');
    expect(a.id).not.toBe(b.id);

    await completeArchiveUpload(a.id, 7);
    expect(await reserveArchiveUpload(alice.id, checksum)).toMatchObject({ state: 'done', documentId: 7 });
    expect((await reserveArchiveUpload(bob.id, checksum)).state).toBe('new');
  });

  it('hashes content, not file names', async () => {
    const user = await createUser();
    const a = await reserveArchiveUpload(user.id, archiveChecksum(bytes));
    await rememberArchiveTask(a.id, 'task-1');
    await completeArchiveUpload(a.id, 99);
    const b = await reserveArchiveUpload(user.id, archiveChecksum(bytes));
    expect(b).toMatchObject({ state: 'done', documentId: 99 });

    const different = await reserveArchiveUpload(user.id, archiveChecksum(otherBytes));
    expect(different.state).toBe('new');
  });
});
