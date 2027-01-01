// Generate both share images from the live Office components with deterministic reduced motion.
import { chromium } from 'playwright';
const base = new URL(process.env.PREVIEW_URL || 'http://localhost:3000');
if (!['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Render locally only');
const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  for (const locale of ['nl', 'de']) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
    await page.goto(`${base.origin}/?taal=${locale}`, { waitUntil: 'networkidle' });
    await page.addStyleTag({
      content: `
      .home-page { height:630px; overflow:hidden; } .night-section,.finale,.brand-footer { display:none; }
      .office-header { border:0; } .office-nav { height:140px; }
      .office-wordmark { font-size:27px; }
      /* De kaart is een stille reclame: alleen kop, belofte en cijfers. De
         trust-regel hoort bij de app-dock op de pagina zelf. */
      .main-links,.office-nav-end,.app-dock,.explore-cue,.hero-actions,.assurances,.post-carriers,.trust-line,.globe-motion,.braini-bubble { display:none !important; }
      .first-scene { --stage:410px; }
      .hero-stage { padding:0; } .hero-copy { width:59%; }
      .hero-copy h1 { font-size:69px; margin-block:24px 38px; }
      .hero-copy > p { font-size:19px; max-width:25em; }
      .post-route { font-size:15px; padding:9px 17px; }
      .hero-visual { width:548px; right:21.6%; top:43%; }
      .braini-hello { --portrait:152px; right:0; bottom:4%; }
      .hero-sky { height:700px; }
      /* The card is a still: never capture a reveal animation mid-flight, or the
         headline lands half transparent depending on how fast the machine is. */
      *, *::before, *::after { animation: none !important; transition: none !important; }
    `,
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images].filter((img) => img.loading !== 'lazy').map((img) => img.decode()),
      );
    });
    await page.screenshot({ path: `public/brand/office-${locale}.jpg`, quality: 90 });
    await page.close();
  }
} finally {
  await browser.close();
}
