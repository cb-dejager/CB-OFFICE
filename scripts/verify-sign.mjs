// "pdf ondertekenen" is de tool die op Google gevonden moet worden. Deze
// controle doet wat een klant doet: pdf kiezen, handtekening tekenen, plaatsen,
// downloaden — en kijkt daarna of de pdf echt veranderd is en of de teller van
// de drie gratis klopt. De pdf verlaat de browser niet, dus er is geen
// server-afhankelijkheid behalve de teller.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { expectClean, openBrowser, openPage, root } from './verify/lib.mjs';
import { jsPDF } from 'jspdf';
import { PDFDocument } from 'pdf-lib';

const doc = new jsPDF();
doc.text('Overeenkomst van opdracht', 20, 40);
doc.text('Tussen partijen A en B.', 20, 60);
doc.addPage();
doc.text('Tweede pagina met voorwaarden.', 20, 40);
const source = Buffer.from(doc.output('arraybuffer'));

/**
 * Klikken "op de pagina": de pagina is hoger dan het venster, dus we laten
 * Playwright eerst scrollen en mikken daarna op een punt dat zeker in beeld is.
 */
async function placeAt(page, fx) {
  const { width } = await page.locator('.sign-stage').boundingBox();
  await page.locator('.sign-stage').click({ position: { x: Math.round(width * fx), y: 140 } });
}

const browser = await openBrowser();
try {
  const { page, issues } = await openPage(browser, { width: 1280, height: 1000 });
  await page.goto(`${root}/pdf-ondertekenen`, { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').innerText(), /PDF ondertekenen/i);
  assert.match(await page.locator('main').innerText(), /verlaat je apparaat niet/i);

  // Scannen en ondertekenen: dezelfde pagina biedt de papieren route aan, en de
  // scan komt als pdf terug in de tool — zonder download of upload.
  const scanCta = page.getByRole('link', { name: /Scannen en ondertekenen/i });
  assert.equal(await scanCta.getAttribute('href'), '/scanner?next=sign');
  await scanCta.click();
  await page.waitForURL(/\/scanner\?next=sign/);
  // Een echte foto als "scan": dezelfde afbeelding die de sociale kaart gebruikt.
  const photo = await readFile('public/brand/office-nl.jpg');
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'brief.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  const signScan = page.getByRole('button', { name: /Onderteken deze pdf/i });
  await signScan.waitFor({ state: 'visible', timeout: 30000 });
  await signScan.click();
  await page.waitForURL(/\/pdf-ondertekenen\?pick=/, { timeout: 30000 });
  await page.locator('.sign-stage canvas').waitFor({ state: 'visible', timeout: 30000 });
  console.log('OK: scan overgedragen aan pdf ondertekenen');

  await page.goto(`${root}/pdf-ondertekenen`, { waitUntil: 'networkidle' });
  await page.locator('input[type=file]').setInputFiles({
    name: 'contract.pdf',
    mimeType: 'application/pdf',
    buffer: source,
  });
  await page.locator('.sign-stage canvas').waitFor({ state: 'visible' });

  // Handtekening typen (hetzelfde pad als in de Briefstudio).
  await page.getByRole('button', { name: 'Handtekening tekenen' }).click();
  await page.getByRole('button', { name: 'Typen' }).click();
  await page.getByLabel('Naam voor de handtekening').fill('Jan Jansen');
  await page.getByRole('button', { name: 'Plaatsen' }).click();
  // Op de pagina klikken zet de handtekening daar.
  await placeAt(page, 0.4);
  await page.locator('.sign-mark').first().waitFor({ state: 'visible' });
  assert.equal(await page.locator('.sign-mark').count(), 1);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ondertekenen en downloaden' }).click();
  const file = await readFile(await (await download).path());
  const signed = await PDFDocument.load(file);
  assert.equal(signed.getPageCount(), 2, 'De ondertekende pdf moet beide pagina’s houden');
  assert.equal(signed.getTitle(), 'contract-ondertekend.pdf', 'Het bestand moet herkenbaar heten');
  assert.ok(file.length > source.length + 1000, 'De handtekening moet echt in de pdf staan');
  assert.match(await page.locator('main').innerText(), /2 van 3 gratis/);
  console.log('OK: pdf ondertekenen — typen, plaatsen, downloaden, teller op 2 van 3');

  // De grens: met de teller op drie komt er geen download meer, maar een aanbod.
  await page.evaluate(() => localStorage.setItem('office.signatures.free', '3'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('input[type=file]').setInputFiles({
    name: 'contract.pdf',
    mimeType: 'application/pdf',
    buffer: source,
  });
  await page.locator('.sign-stage canvas').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Handtekening tekenen' }).click();
  await page.getByRole('button', { name: 'Typen' }).click();
  await page.getByLabel('Naam voor de handtekening').fill('Jan Jansen');
  await page.getByRole('button', { name: 'Plaatsen' }).click();
  await placeAt(page, 0.3);
  let downloaded = false;
  page.once('download', () => {
    downloaded = true;
  });
  await page.getByRole('button', { name: 'Ondertekenen en downloaden' }).click();
  await page.getByText('Je gratis handtekeningen zijn gebruikt').waitFor({ state: 'visible' });
  await page.waitForTimeout(500);
  assert.equal(downloaded, false, 'Na drie gratis mag er niets meer gedownload worden');
  assert.match(await page.locator('main').innerText(), /Office Premium/);
  console.log('OK: na drie gratis een aanbod in plaats van een download');

  // De SEO-kant: de pagina moet in de sitemap staan en zijn eigen structured data hebben.
  const sitemap = await (await page.request.get(`${root}/sitemap.xml`)).text();
  assert.match(sitemap, /\/pdf-ondertekenen<\/loc>/);
  const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').last().innerText());
  const types = schema['@graph'].map((node) => node['@type']);
  assert.deepEqual(types, ['SoftwareApplication', 'HowTo', 'FAQPage']);
  expectClean(issues);
  console.log('OK: vindbaar — sitemap, SoftwareApplication, HowTo en FAQPage');
} finally {
  await browser.close();
}
