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
} finally {
  await browser.close();
}
