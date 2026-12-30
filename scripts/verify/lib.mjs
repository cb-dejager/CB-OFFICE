// Shared plumbing for the browser checks. Every script below opens its own
// browser, so a failure names one concern ("SEO", "layout", "accessibility")
// instead of hiding behind whichever assertion ran first in a single long flow.
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

export const root = new URL(process.env.PREVIEW_URL || 'http://localhost:3000').origin;
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

export async function openBrowser() {
  await mkdir('test-results', { recursive: true });
  return chromium.launch({
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
}

/**
 * A page that records everything that went wrong while the check ran: script
 * errors, console errors and any HTTP response >= 400 (Braini's optional relay
 * excluded). The check ends with expectClean(), so one missing asset fails the
 * step that touched it instead of passing silently.
 */
export async function openPage(browser, { width, height, motion = 'reduce' }) {
  const issues = [];
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 760,
    isMobile: width < 760,
    reducedMotion: motion,
  });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (err) => issues.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') issues.push(msg.text().slice(0, 100));
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('/api/braini/')) issues.push(`${r.status()}: ${r.url()}`);
  });
  return { page, issues };
}

/** Run axe for WCAG A/AA over the current page and record violations. */
export async function auditAccessibility(page, issues, label) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return res.violations.map((row) => [row.id, row.nodes.map((n) => n.target)]);
  });
  if (violations.length) issues.push([label, violations]);
}

/** Fail if the page logged an error, a 404 or an accessibility violation. */
export function expectClean(issues) {
  assert.deepEqual(issues, []);
}
