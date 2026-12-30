// The customer journey: the home page's Braini conversation has to accept a
// free-text question, produce a draft and hand it to the studio locally, without
// putting the text in the URL. Split out of verify-customer.mjs so a broken
// sitemap or a chart colours no longer hides a broken checkout entry point.
import { strict as assert } from 'node:assert';
import { expectClean, openBrowser, openPage, root } from './verify/lib.mjs';

const browser = await openBrowser();
try {
  const { page, issues } = await openPage(browser, { width: 1366, height: 768 });
  await page.goto(root, { waitUntil: 'networkidle' });
  await page.locator('.braini-hello').click();
  const chat = page.getByRole('dialog');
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
  await page.waitForURL(/gratis\?start=ai/);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('textarea')].some((el) => el.value.includes('van twee weken')),
  );
  assert.ok(!page.url().includes('uitstel'));
  expectClean(issues);
  console.log('OK: private Braini chat, local draft to studio');
} finally {
  await browser.close();
}
