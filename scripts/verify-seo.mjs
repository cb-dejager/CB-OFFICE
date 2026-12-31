// What search engines and link previews see: hreflang, structured data, the
// sitemap's exact URL set, the share cards and the language switch. These are
// content contracts, so they fail here rather than halfway through a journey.
import { strict as assert } from 'node:assert';
import { expectClean, openBrowser, openPage, root } from './verify/lib.mjs';

const browser = await openBrowser();
try {
  const { page, issues } = await openPage(browser, { width: 1366, height: 768 });
  const home = () => page.goto(root, { waitUntil: 'networkidle' });
  await home();
  const alternates = await page.locator('link[rel=alternate][hreflang]').count();
  assert.equal(alternates, 3);
  const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
  assert.equal(schema['@type'], 'WebApplication');
  const sitemap = await (await page.request.get(`${root}/sitemap.xml`)).text();
  assert.equal((sitemap.match(/<loc>/g) || []).length, 14);
  assert.match(sitemap, /\/prijzen<\/loc>/);
  assert.doesNotMatch(sitemap, /login|dashboard|admin|checkout/);
  // The 1200x630 share cards are referenced by src/lib/seo.ts but are generated
  // assets (scripts/build-social.mjs), not source files.
  for (const lang of ['nl', 'de']) {
    const share = await page.request.get(`${root}/brand/office-${lang}.jpg`);
    assert.ok(
      share.ok(),
      `Missing og:image /brand/office-${lang}.jpg (${share.status()}) — run scripts/build-social.mjs against a local preview and commit both cards`,
    );
  }
  const login = await page.request.get(`${root}/login`);
  assert.equal(login.status(), 200);
  await page.goto(`${root}/login`, { waitUntil: 'networkidle' });
  assert.match(await page.locator('meta[name=robots]').getAttribute('content'), /noindex/);
  await home();
  await page.locator('.lang-toggle').click();
  await page.getByText('Deutsch', { exact: true }).click();
  await page.waitForFunction(
    () =>
      document.documentElement.lang === 'de' &&
      document.querySelector('link[rel=canonical]')?.href.endsWith('?taal=de'),
  );
  await page.screenshot({ path: 'test-results/office-de.png' });
  expectClean(issues);
  console.log('OK: localized SEO, share cards, sitemap and language switch');
} finally {
  await browser.close();
}
