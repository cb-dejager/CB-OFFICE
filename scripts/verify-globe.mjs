// The globe is the one heavy, failure-prone piece of the landing page: it has to
// fall back to the 2D renderer when WebGL is unavailable, the still toggle has to
// work in that state, and the poster has to be the full-resolution asset.
import { strict as assert } from 'node:assert';
import { expectClean, openBrowser, openPage, root } from './verify/lib.mjs';

const browser = await openBrowser();
try {
  const desktop = await openPage(browser, { width: 1366, height: 768 });
  await desktop.page.goto(root, { waitUntil: 'networkidle' });
  assert.equal(await desktop.page.locator('.globe-cover').evaluate((img) => img.naturalWidth), 1000);

  // A customer on a machine without WebGL still gets a globe, not a hole.
  const fallback = await openPage(browser, { width: 1366, height: 768, motion: 'no-preference' });
  await fallback.page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type.startsWith('webgl') ? null : get.call(this, type, ...options);
    };
  });
  await fallback.page.goto(root, { waitUntil: 'networkidle' });
  await fallback.page.locator('.globe-2d canvas').waitFor();
  // Eerst stilstillen, dán het artefact: de 2D-globe tekent anders eindeloos
  // door met requestAnimationFrame en dan duurt de schermafdruk op een machine
  // zonder GPU veel te lang. Ruime time-out: dit artefact is voor mensen, het
  // oordeel hieronder niet.
  await fallback.page.locator('.globe-motion').click();
  assert.equal(await fallback.page.locator('.cinematic-globe').getAttribute('data-still'), 'true');
  await fallback.page.screenshot({ path: 'test-results/globe-cpu.png', timeout: 45_000 });
  await fallback.page.close();

  expectClean([...desktop.issues, ...fallback.issues]);
  console.log('OK: globe poster at full resolution, 2D fallback and still toggle');
} finally {
  await browser.close();
}
