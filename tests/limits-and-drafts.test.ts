import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowCall } from '@/lib/limits';
import { explicitDate } from '@/lib/drafts';
import { openFields } from '@/lib/document-fields';

const START = new Date('2026-03-01T09:00:00Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('allowCall', () => {
  it('stops a user at the per-user allowance', () => {
    const user = 'ai-user-cap';
    for (let i = 0; i < 40; i++) expect(allowCall('ai', user), `call ${i + 1}`).toBe(true);
    expect(allowCall('ai', user)).toBe(false);
  });

  it('frees the allowance again after an hour', () => {
    const user = 'ai-user-window';
    for (let i = 0; i < 40; i++) allowCall('ai', user);
    expect(allowCall('ai', user)).toBe(false);
    vi.setSystemTime(new Date(START.getTime() + 3_600_001));
    expect(allowCall('ai', user)).toBe(true);
  });

  it('stops the service at its global allowance regardless of user', () => {
    // checks: 12 per user, 30 per process.
    for (let user = 0; user < 3; user++)
      for (let i = 0; i < 10; i++) expect(allowCall('checks', `global-${user}`)).toBe(true);
    expect(allowCall('checks', 'global-3')).toBe(false);
  });
});

describe('explicitDate', () => {
  it('reads a Dutch deadline', () => {
    expect(explicitDate('Reageer uiterlijk 15-03-2026 op dit besluit')).toBe('2026-03-15');
    expect(explicitDate('voor 1-2-2026')).toBe('2026-02-01');
  });

  it('reads a German deadline', () => {
    expect(explicitDate('Antwort bis spätestens 01.12.2026')).toBe('2026-12-01');
  });

  it('ignores impossible dates and text without a labelled date', () => {
    expect(explicitDate('uiterlijk 31-02-2026')).toBe('');
    expect(explicitDate('uiterlijk 15-03-26')).toBe('');
    expect(explicitDate('Wij schreven op 15-03-2026 een brief')).toBe('');
    expect(explicitDate('')).toBe('');
  });
});

describe('openFields', () => {
  it('finds placeholders in subject and body', () => {
    expect(openFields({ subject: 'Bezwaar', body: 'Mijn IBAN is [IBAN].' })).toEqual(['iban']);
    // 'Kenmerk' is an alias of the shared reference field.
    expect(openFields({ subject: '[Kenmerk]', body: 'Geachte heer' })).toEqual(['ref']);
  });

  it('tells sender and recipient apart from the surrounding words', () => {
    expect(openFields({ subject: '', body: 'Geachte [Naam],' })).toEqual(['recipient']);
    expect(openFields({ subject: '', body: '[Naam]\nDorpsstraat 1' })).toEqual(['sender']);
    expect(openFields({ subject: '', body: 'Groeten,\n[Naam]' })).toEqual(['sender']);
  });

  it('deduplicates and ignores over-long brackets', () => {
    expect(openFields({ subject: '[IBAN]', body: '[IBAN] en [IBAN]' })).toEqual(['iban']);
    expect(openFields({ subject: '', body: `[${'x'.repeat(100)}]` })).toEqual([]);
  });
});
