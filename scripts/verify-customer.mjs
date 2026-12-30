import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const origin = process.env.PREVIEW_URL || 'http://localhost:3000';
const root = new URL(origin).origin;
const browser = await chromium.launch({
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const issues = [];
const firstPage = async (width, height, motion = 'reduce') => {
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
  return page;
};
async function access(page, label) {
  await page.addScriptTag({ path: axe });
  const result = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return res.violations.map((row) => [row.id, row.nodes.map((n) => n.target)]);
  });
  if (result.length) issues.push([label, result]);
}
await mkdir('test-results', { recursive: true });
try {
  const desktop = await firstPage(1366, 768);
  const home = () => desktop.goto(root, { waitUntil: 'networkidle' });
  await home();
  await access(desktop, 'home');
  assert.equal(await desktop.locator('.globe-cover').evaluate((img) => img.naturalWidth), 1000);
  const links = await desktop.locator('link[rel=alternate][hreflang]').count();
  assert.equal(links, 3);
  const schema = JSON.parse(await desktop.locator('script[type="application/ld+json"]').innerText());
  assert.equal(schema['@type'], 'WebApplication');
  const sitemap = await (await desktop.request.get(`${root}/sitemap.xml`)).text();
  assert.equal((sitemap.match(/<loc>/g) || []).length, 12);
  assert.doesNotMatch(sitemap, /login|dashboard|admin|checkout/);
  // The 1200x630 share cards are referenced by src/lib/seo.ts but are generated
  // assets (scripts/build-social.mjs), not source files.
  for (const lang of ['nl', 'de']) {
    const share = await desktop.request.get(`${root}/brand/office-${lang}.jpg`);
    assert.ok(
      share.ok(),
      `Missing og:image /brand/office-${lang}.jpg (${share.status()}) — run scripts/build-social.mjs against a local preview and commit both cards`,
    );
  }
  await desktop.locator('.braini-hello').click();
  const chat = desktop.getByRole('dialog');
  await access(desktop, 'chat');
  await chat.getByText('Wat kost het?', { exact: true }).click();
  assert.match(await chat.innerText(), /1,49[\s\S]*3,99/);
  await chat.getByText('Andere vraag').click();
  await chat.getByText('Brief schrijven', { exact: true }).click();
  await chat.locator('input').fill('Ik vraag twee weken uitstel');
  await chat.locator('input').press('Enter');
  await chat.getByText('Bekijk voorbeeldbrief').click();
  await chat.locator('.braini-letter').waitFor();
  assert.match(await chat.innerText(), /twee weken/);
  await chat.getByText('Bewerk in Briefstudio').click();
  await desktop.waitForURL(/gratis\?start=ai/);
  await desktop.waitForFunction(() =>
    [...document.querySelectorAll('textarea')].some((el) => el.value.includes('van twee weken')),
  );
  assert.ok(!desktop.url().includes('uitstel'));
  console.log('OK: localized SEO, private Braini chat, local draft to studio');
  await home();
  await desktop.locator('.lang-toggle').click();
  await desktop.getByText('Deutsch', { exact: true }).click();
  await desktop.waitForFunction(
    () =>
      document.documentElement.lang === 'de' &&
      document.querySelector('link[rel=canonical]')?.href.endsWith('?taal=de'),
  );
  await desktop.screenshot({ path: 'test-results/office-de.png' });
  await desktop.close();
  const mobile = await firstPage(390, 844);
  await mobile.goto(root, { waitUntil: 'networkidle' });
  await access(mobile, 'mobile');
  for (const width of [320, 375, 390, 500, 590, 750, 761, 800, 940, 950, 1024, 1080, 1100, 1250, 1440]) {
    await mobile.setViewportSize({ width, height: 844 });
    // Chromium updates its CSS media queries asynchronously after device rotation.
    await mobile.waitForFunction(
      (w) =>
        window.innerWidth === w &&
        (getComputedStyle(document.querySelector('.main-links')).display === 'none') === w <= 940,
      width,
    );
    await mobile.waitForTimeout(310);
    const fit = await mobile
      .waitForFunction(
        () => {
          const avatar = document.querySelector('.braini-portrait').getBoundingClientRect();
          const nav = document.querySelector('.office-nav-end').getBoundingClientRect();
          return (
            avatar.left >= 0 &&
            avatar.right <= innerWidth &&
            nav.right <= innerWidth &&
            document.documentElement.scrollWidth <= innerWidth
          );
        },
        null,
        { timeout: 2500 },
      )
      .then(
        () => true,
        () => false,
      );
    if (!fit) issues.push(`Out of bounds at ${width}`);
  }
  await mobile.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/scanner', '/login', '/gratis?start=ai']) {
    await mobile.goto(root + path, { waitUntil: 'networkidle' });
    await access(mobile, path);
    if (path === '/login')
      assert.match(await mobile.locator('meta[name=robots]').getAttribute('content'), /noindex/);
  }
  await mobile.close();
  const fallback = await firstPage(1366, 768, 'no-preference');
  await fallback.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type.startsWith('webgl') ? null : get.call(this, type, ...options);
    };
  });
  await fallback.goto(root, { waitUntil: 'networkidle' });
  await fallback.locator('.globe-2d canvas').waitFor();
  await fallback.screenshot({ path: 'test-results/globe-cpu.png' });
  await fallback.locator('.globe-motion').click();
  assert.equal(await fallback.locator('.cinematic-globe').getAttribute('data-still'), 'true');
  await fallback.close();
  assert.deepEqual(issues, []);
  console.log(
    'OK: no serious accessibility violations in the tested states; mobile and desktop layouts, language, globe without WebGL',
  );
} finally {
  await browser.close();
}
