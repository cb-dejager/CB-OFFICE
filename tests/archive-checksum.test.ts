import { describe, expect, it } from 'vitest';
import { archiveChecksum } from '@/lib/archive-uploads';

/**
 * The upload dedupe key. It has to depend on the bytes only — the same scan
 * uploaded under a different file name must still hit the same archive document —
 * and it is stored in a varchar(64), so a hex sha256 has to fit exactly.
 */
describe('archive checksum', () => {
  it('is a stable 64-character hex digest of the content', () => {
    const digest = archiveChecksum(Buffer.from('%PDF-1.4 een brief'));
    expect(digest).toBe(archiveChecksum(Buffer.from('%PDF-1.4 een brief')));
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when a single byte changes', () => {
    const a = archiveChecksum(Buffer.from('een brief'));
    const b = archiveChecksum(Buffer.from('een brief.'));
    expect(a).not.toBe(b);
  });
});
