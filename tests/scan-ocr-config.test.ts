import { describe, expect, it } from 'vitest';
import { ocrBudgetMs, ocrConcurrency } from '@/lib/scan-ocr';
import { withEnv } from './db/support';

/**
 * Two knobs decide how hard the scanner leans on Paperless, so the parsing has to
 * be boring: a missing or nonsensical value falls back to the safe default instead
 * of disabling the limiter or the budget.
 */
describe('scan OCR configuration', () => {
  it('defaults to two pages at a time and a three-minute budget', async () => {
    await withEnv({}, async () => {
      delete process.env.PAPERLESS_OCR_CONCURRENCY;
      delete process.env.PAPERLESS_OCR_BUDGET_MS;
      expect(ocrConcurrency()).toBe(2);
      expect(ocrBudgetMs()).toBe(180_000);
    });
  });

  it('clamps concurrency to 1–6', async () => {
    await withEnv({ PAPERLESS_OCR_CONCURRENCY: '0' }, async () => {
      expect(ocrConcurrency()).toBe(1);
    });
    await withEnv({ PAPERLESS_OCR_CONCURRENCY: '99' }, async () => {
      expect(ocrConcurrency()).toBe(6);
    });
    await withEnv({ PAPERLESS_OCR_CONCURRENCY: '3' }, async () => {
      expect(ocrConcurrency()).toBe(3);
    });
  });

  it('ignores a value that is not a number', async () => {
    await withEnv({ PAPERLESS_OCR_CONCURRENCY: 'twee', PAPERLESS_OCR_BUDGET_MS: '' }, async () => {
      expect(ocrConcurrency()).toBe(2);
      expect(ocrBudgetMs()).toBe(180_000);
    });
  });

  it('keeps the budget within 5 seconds and 10 minutes', async () => {
    await withEnv({ PAPERLESS_OCR_BUDGET_MS: '10' }, async () => {
      expect(ocrBudgetMs()).toBe(5_000);
    });
    await withEnv({ PAPERLESS_OCR_BUDGET_MS: '9999999' }, async () => {
      expect(ocrBudgetMs()).toBe(600_000);
    });
  });
});
