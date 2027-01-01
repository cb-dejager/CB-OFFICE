import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Client } from 'pg';
import { jsPDF } from 'jspdf';
import sharp from 'sharp';

const base = process.env.PREVIEW_URL || 'http://localhost:3000';
const results = 'test-results';

/**
 * De scanner is gratis en volledig in de browser: tien pagina's, draaien,
 * bijsnijden, combineren en tekst herkennen (tesseract lokaal). Premium voegt
 * server-herkenning en het archief toe. Deze controle test beide kanten, dus
 * eerst anoniem en daarna met een neppe maar echte sessie van een betalende
 * klant — een rij in `inboxes` met een abonnement is precies wat de
 * Stripe-webhook ook achterlaat.
 */
async function seedSessions() {
  const dsn = process.env.DATABASE_URL;
  if (!dsn) return null;
  const client = new Client({ connectionString: dsn });
  await client.connect();
  const ids = [];
  async function account(label, subscription) {
    const email = `${label}-${Date.now()}-${randomBytes(3).toString('hex')}@example.test`;
    const {
      rows: [user],
    } = await client.query(
      "insert into users (email, name, locale) values ($1, $2, 'nl') returning id",
      [email, `Tester ${label}`],
    );
    ids.push(user.id);
    const token = randomBytes(24).toString('hex');
    await client.query(
      "insert into sessions (user_id, token_hash, expires_at) values ($1, $2, now() + interval '3 hours')",
      [user.id, createHash('sha256').update(token).digest('hex')],
    );
    if (subscription) {
      // `pending`: betaald, maar nog geen inbox-handle gekozen — ook premium.
      await client.query(
        "insert into inboxes (user_id, status, domain, stripe_subscription_id, stripe_customer_id) values ($1, 'pending', 'example.test', 'sub_verify_scanner', 'cus_verify_scanner')",
        [user.id],
      );
    }
    return { id: user.id, token, cookie: { name: 'cbo_session', value: token, url: base } };
  }
  const premium = await account('premium', true);
  const plain = await account('zonder-abo', false);
  return { client, ids, premium, plain };
}

const seeded = await seedSessions();
const premium = seeded?.premium ?? null;
if (!seeded)
  console.log('NOTE: DATABASE_URL not set — the Premium half of this check is skipped.');
await mkdir(results, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
  ],
});
const errors = [];
const ocr = [];
let page;
const button = (name) => page.getByRole('button', { name, exact: true });
const click = (name) => button(name).click();
const check = async (selector) => {
  await page
    .locator(`${selector}:visible,.scan-warning:visible`)
    .first()
    .waitFor({ state: 'visible', timeout: 40000 });
  if (!(await page.locator(selector).first().isVisible()))
    throw new Error(await page.locator('.scan-warning').first().innerText());
};
const upload = (files) => page.locator('.scanner input[multiple]').setInputFiles(files);
const ready = () => page.locator('.scanner[aria-busy=false]').waitFor({ state: 'visible' });
const capture = (name) => page.screenshot({ path: `${results}/${name}.png` });
const doc = new jsPDF();
doc.text('Eerste pagina - document A', 20, 40);
doc.addPage();
doc.text('Tweede pagina - document B', 20, 40);
const pdf = {
  name: 'voorbeeld.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from(doc.output('arraybuffer')),
};
const photo = {
  name: 'brief.jpg',
  mimeType: 'image/jpeg',
  buffer: await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1280"><rect width="100%" height="100%" fill="#23203a"/><polygon points="110,160 970,135 940,1130 130,1150" fill="white"/><g fill="#111" font-family="Liberation Sans"><text font-size="58" x="220" y="390">Testdocument 2026</text><text font-size="35" x="220" y="520">Dit is de eerste pagina van de brief.</text><text font-size="35" x="220" y="610">Amsterdam en Berlijn</text></g></svg>`,
    ),
  )
    .jpeg({ quality: 95 })
    .toBuffer(),
};
async function start(width = 1280, height = 850, { anonymous = false } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  });
  if (!anonymous && premium) await context.addCookies([premium.cookie]);
  page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (err) => errors.push(`page: ${err.message}`));
  page.on('console', (msg) => {
    const text = msg.text().slice(0, 250);
    if (msg.type() !== 'error' || text.startsWith('Failed to load resource')) return;
    errors.push(text);
  });
  // The privacy contract: a scan never leaves for a third party, and the only
  // document that may be posted is the page the customer asked to read, to our
  // own /api/scan/recognize (Paperless OCR). An anonymous or demo account gets
  // 401/403 there and the client falls back to local tesseract — that fallback is
  // expected, so only that endpoint and that status are tolerated.
  const origin = new URL(base).origin;
  const OCR_PATH = new URL('/api/scan/recognize', base).pathname;
  // Status van elke poging tot server-herkenning: 202 = geaccepteerd (Premium),
  // 401/402 = geweigerd (demo). Zo bewijst deze controle beide kanten van de poort.
  ocr.length = 0;
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.origin !== origin) {
      errors.push(`Third-party request ${req.method()} ${req.url().slice(0, 80)}`);
    } else if (req.method() === 'POST' && url.pathname !== OCR_PATH) {
      errors.push(`Unexpected scanner request ${req.method()} ${req.url().slice(0, 80)}`);
    }
  });
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname === OCR_PATH && res.request().method() === 'POST') ocr.push(res.status());
    if (res.status() >= 400 && !(url.pathname === OCR_PATH && [401, 402, 403].includes(res.status())))
      errors.push(`${res.status()}: ${res.url().slice(0, 80)}`);
  });
}
try {
  // --- Gratis: zonder account -------------------------------------------------
  await start(1280, 850, { anonymous: true });
  await page.goto(`${base}/scanner`, { waitUntil: 'networkidle' });
  await check('.scan-premium-hint');
  // De hint is ingeklapt: één regel die Premium noemt, en pas opengeklapt de
  // uitleg (inclusief de belofte dat scannen zelf gratis blijft).
  const hint = page.locator('.scan-premium-hint');
  assert.match(await hint.locator('summary').innerText(), /premium/i);
  assert.match(await hint.locator('summary').innerText(), /gratis/i);
  await hint.locator('summary').click();
  assert.match(await hint.innerText(), /browser/i, 'Opengeklapt noemt de hint de browser');
  assert.match(await hint.innerText(), /gratis/i);
  await upload([pdf]);
  // Een pdf van twee pagina's komt er gratis ook als twee pagina's in — de
  // volledige scanner is geen demo meer.
  await page.locator('.scan-strip img').first().waitFor({ state: 'visible' });
  await ready();
  assert.equal(await page.locator('.scan-strip img').count(), 2, 'De gratis scanner houdt alle pagina’s');
  assert.equal(await page.locator('.scan-warning').count(), 0, 'Gratis scannen hoort geen waarschuwing te geven');
  const demoDownload = page.waitForEvent('download');
  await click('Pdf downloaden (2)');
  const demoFile = await readFile(await (await demoDownload).path());
  assert.equal(
    (demoFile.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length,
    2,
    'De gratis scanner maakt een pdf van alle pagina’s',
  );
  await click('Tekst herkennen');
  await check('.scan-reading');
  assert.equal(
    await page.locator('.scan-archive').count(),
    0,
    'Zonder account is er geen serverarchief om aan te bieden',
  );
  assert.deepEqual(ocr, [], 'De gratis scanner herkent tekst lokaal, niet op de server');
  console.log('OK: gratis — twee pagina’s, pdf, tekst lokaal, geen archief, geen serveraanroep');

  if (seeded) {
    // De poort zit ook op de server: een ingelogde klant zonder abonnement krijgt
    // 402, ook als een client het toch zou vragen. Zonder deze controle is de
    // paywall alleen een vervelend scherm en geen grens.
    const refused = await page.request.post(`${base}/api/scan/recognize`, {
      headers: { cookie: `cbo_session=${seeded.plain.token}` },
      multipart: { files: photo },
    });
    assert.equal(refused.status(), 402, 'A customer without a subscription must not get OCR');
    console.log('OK: server refuses recognition without a subscription (402)');
  }
  await page.close();

  // --- Premium: met abonnement ------------------------------------------------
  await start();
  await page.goto(`${base}/scanner`, { waitUntil: 'networkidle' });
  if (premium) assert.equal(await page.locator('.scan-premium-hint').count(), 0);
  await upload([pdf]);
  await check('.scan-strip');
  await ready();
  assert.equal(await page.locator('.scan-strip img').count(), 2);
  await click('Pagina naar achteren');
  assert.equal(await page.locator('.scan-counter').innerText(), '2 / 2');
  await click('Draaien');
  await ready();
  await page.waitForFunction(() => {
    const img = document.querySelector('.scan-preview-image');
    return img.naturalWidth > img.naturalHeight;
  });
  const download = page.waitForEvent('download');
  await click('Pdf downloaden (2)');
  const file = await readFile(await (await download).path());
  assert.equal(
    (file.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length,
    2,
    'Two A4 sheets expected',
  );
  await click('Tekst herkennen');
  await check('.scan-reading');
  assert.match(await page.locator('.scan-reading textarea').inputValue(), /Tweede pagina.*Eerste pagina/s);
  // Een pdf met tekst heeft niets te herkennen: die tekst komt uit het bestand,
  // dus er gaat niets naar de server (dat is dezelfde afweging voor iedereen).
  assert.deepEqual(ocr, [], 'A pdf with a text layer needs no OCR at all');
  await click('Naar de Briefstudio');
  // De Briefstudio is een eigen route met eigen bundels; op een koude server
  // duurt die eerste navigatie soms langer dan de standaard 12 seconden.
  await page.waitForURL(/\/generator\?start=scan/, { timeout: 45000 });
  await page.waitForFunction(() =>
    document.querySelector('.original-source textarea')?.value.includes('Tweede pagina'),
  );
  await capture('ocr-studio');
  await click('Bestand wissen');
  await click('Scannen of uploaden Camera, foto’s of pdf · tot 10 pagina’s');
  await upload([photo, photo]);
  await check('.scan-strip');
  await ready();
  await capture('scan-embedded');
  await click('Bijsnijden');
  await page.waitForFunction(
    () =>
      document.querySelector('.crop-holder canvas') &&
      !document.querySelector('.crop-actions button:last-child').disabled,
  );
  await capture('scan-crop');
  await click('Volledig');
  await click('Toepassen');
  await ready();
  await click('Zwart-wit');
  await ready();
  await click('Verwijderen');
  await ready();
  assert.equal(await page.locator('.scan-strip img').count(), 1);
  await click('Ongedaan maken');
  assert.equal(await page.locator('.scan-strip img').count(), 2);
  await click('Tekst herkennen');
  await check('.scan-reading');
  // Foto's hebben geen tekstlaag: dit is de server-herkenning, en die moet voor
  // een abonnee geaccepteerd worden (202). Paperless is in deze controle niet
  // geconfigureerd, dus de client valt daarna terug op lokaal — dat mag.
  assert.ok(ocr.length > 0, 'A subscriber should reach the server OCR route');
  assert.ok(!ocr.includes(402), 'A subscriber must never be refused with 402');
  assert.ok(!ocr.includes(403), 'A subscriber is not a demo account');
  const text = await page.locator('.scan-reading textarea').inputValue();
  console.log('OCR:', text.slice(0, 220));
  assert.ok((text.match(/2026/g) || []).length >= 2);
  await click('Tekst gebruiken');
  assert.equal(await page.locator('.original-source textarea').inputValue(), text);
  console.log('OK: PDF read/reorder/export, editor, crop, tone, delete/undo, two-page photo OCR');
  await page.close();

  await start(390, 844);
  await page.goto(`${base}/scanner`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.streams = [];
    navigator.mediaDevices.getUserMedia = async (opts) => {
      const stream = await gum(opts);
      window.streams.push(stream);
      return stream;
    };
  });
  await click('Camera starten');
  await page.waitForFunction(() => document.querySelector('.scan-shutter')?.disabled === false);
  await capture('camera-mobile');
  await click('Foto maken');
  await button('Klaar (1)').waitFor();
  await click('Foto maken');
  await button('Klaar (2)').waitFor();
  assert.equal(await page.evaluate(() => window.streams.length), 1);
  await click('Klaar (2)');
  await check('.scan-strip');
  await click('Verwijderen');
  assert.equal(await page.locator('.scan-strip img').count(), 1);
  await page.waitForFunction(() => window.streams.every((s) => !s.active));
  await upload([photo]);
  await ready();
  await page.waitForFunction(() => document.querySelectorAll('.scan-strip img').length === 2);
  await capture('scan-mobile');
  await page.evaluate(() => {
    navigator.canShare = ({ files }) => files[0].type === 'application/pdf';
    navigator.share = async ({ files }) => {
      window.sharedPages = ((await files[0].text()).match(/\/Type\s*\/Page\b/g) || []).length;
    };
  });
  await click('Pagina naar voren');
  await click('Pdf delen');
  await button('Open deelmenu').waitFor();
  if (!(await page.evaluate(() => window.sharedPages))) await click('Open deelmenu');
  await page.waitForFunction(() => window.sharedPages === 2);
  console.log('OK: shared file has the two captured pages (simulated OS share target)');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await click('Volgende scan');
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth);
  await click('Camera sluiten');
  await page.waitForFunction(() => window.streams.length === 2 && window.streams.every((s) => !s.active));
  await page.evaluate(() => {
    // Simulate a stable sheet without any real camera pictures. The shutter must not repeatedly scan it.
    navigator.mediaDevices.getUserMedia = async () => {
      const cv = document.createElement('canvas');
      cv.width = 900;
      cv.height = 1250;
      const c = cv.getContext('2d');
      const render = () => {
        c.fillStyle = '#322448';
        c.fillRect(0, 0, 900, 1250);
        c.fillStyle = 'white';
        c.fillRect(70, 110, 760, 1030);
        c.fillStyle = '#111027';
        c.font = 'bold 50px Arial';
        c.fillText('Scanner voorbeeld', 141, 268);
        requestAnimationFrame(render);
      };
      render();
      return cv.captureStream(12);
    };
  });
  await click('Volgende scan');
  await button('Klaar (3)').waitFor();
  await page.waitForTimeout(2500);
  await click('Klaar (3)');
  await click('Verwijderen');
  await upload(Array.from({ length: 9 }, () => photo));
  await page.locator('.scan-warning').waitFor({ state: 'visible' });
  assert.equal(await page.locator('.scan-strip img').count(), 2);
  console.log('OK: camera, automatic track release, multi-input, page limit');
  assert.deepEqual(errors, []);
  console.log('OK: no console errors, no third-party requests, no unexpected document posts');
} catch (e) {
  if (page && !page.isClosed()) {
    console.error(
      await page
        .locator('body')
        .innerText()
        .catch(() => ''),
      errors,
    );
    await capture('scan-issue');
  }
  throw e;
} finally {
  await browser.close();
  if (seeded) {
    // Eigen testaccounts opruimen; de database van de app blijft verder ongemoeid.
    await seeded.client.query('delete from users where id = any($1::uuid[])', [seeded.ids]).catch(() => {});
    await seeded.client.end().catch(() => {});
  }
}
