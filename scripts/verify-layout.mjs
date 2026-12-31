// Responsive layout sweep: the Braini portrait, the nav end and the document
// itself must stay inside the viewport at every breakpoint the CSS defines, and
// the main links switch off below 940px. Pure geometry — no content assertions.
import { strict as assert } from 'node:assert';
import { openBrowser, openPage, root } from './verify/lib.mjs';

const widths = [320, 375, 390, 500, 590, 750, 761, 800, 940, 950, 1024, 1080, 1100, 1250, 1440];
const browser = await openBrowser();
try {
  const { page } = await openPage(browser, { width: 390, height: 844 });
  await page.goto(root, { waitUntil: 'networkidle' });
  const outOfBounds = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    // Chromium updates its CSS media queries asynchronously after device rotation.
    await page.waitForFunction(
      (w) =>
        window.innerWidth === w &&
        (getComputedStyle(document.querySelector('.main-links')).display === 'none') === w <= 940,
      width,
    );
    await page.waitForTimeout(310);
    const fits = await page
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
    if (!fits) outOfBounds.push(width);
  }
  assert.deepEqual(outOfBounds, [], 'layout spills outside the viewport at these widths');
  console.log(`OK: layout fits at ${widths.length} breakpoints from 320px to 1440px`);

  // De abonnementspagina is de eerste publieke pagina met een prijskaart-grid en
  // een knop naast een lange lijst; die twee mogen op smalle schermen niet
  // buiten het scherm vallen.
  const pricingSpills = [];
  for (const width of [320, 390, 500, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${root}/prijzen`, { waitUntil: 'networkidle' });
    // Gewone herhaalde metingen in plaats van waitForFunction: na een lange
    // reeks resizes/navigaties wil de geïnjecteerde polling nog weleens blijven
    // hangen, en dan meldt de controle een overloop die er niet is.
    let fits = false;
    for (let attempt = 0; attempt < 20 && !fits; attempt++) {
      fits = await page.evaluate(
        (w) =>
          innerWidth === w &&
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('main .cb-card, main .cb-btn')].every((el) => {
            const box = el.getBoundingClientRect();
            return box.left >= -1 && box.right <= innerWidth + 1;
          }),
        width,
      );
      if (!fits) await page.waitForTimeout(150);
    }
    if (!fits) pricingSpills.push(width);
  }
  assert.deepEqual(pricingSpills, [], 'the pricing page spills outside the viewport at these widths');
  console.log('OK: pricing page fits at 320, 390, 500, 768, 1024 and 1440px');
} finally {
  await browser.close();
}
