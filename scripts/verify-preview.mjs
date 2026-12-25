import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const base = process.env.PREVIEW_URL || 'http://localhost:3000';
if (new URL(base).hostname !== 'localhost')
  throw new Error('Run the virtual authenticator test on localhost only.');
const testLogin = `passkey-${Date.now()}@example.test`;
await fs.mkdir('test-results', { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  ignoreHTTPSErrors: true,
});
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

try {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(5200);
  await page.screenshot({ path: 'test-results/landing-desktop.png', fullPage: false });
  const globe = await page
    .locator('.hero-visual canvas')
    .first()
    .evaluate((canvas) => ({ width: canvas.width, height: canvas.height }));
  if (!globe.width || !globe.height) throw new Error('Landing globe canvas is empty');

  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(5200);
  await page.screenshot({ path: 'test-results/login-desktop.png', fullPage: false });

  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  await page.getByRole('tab', { name: 'Nieuw account' }).click();
  await page.getByLabel('Volledige naam').fill('WebAuthn Test');
  await page.getByLabel('E-mailadres').fill(testLogin);
  await page.getByRole('button', { name: 'Passkey aanmaken' }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
  await page.screenshot({ path: 'test-results/dashboard-passkey.png', fullPage: false });
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Inloggen met passkey' }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
  const credentials = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  console.log(`PASSKEY_FLOW_OK credentials=${credentials.credentials.length} final=${page.url()}`);

  await page.goto(`${base}/profiel`, { waitUntil: 'networkidle' });
  await page.getByText('Passkeys & apparaten').waitFor();
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'usb',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  await page.getByRole('button', { name: 'Passkey toevoegen' }).click();
  await page.getByText(/Nieuwe passkey gekoppeld/).waitFor({ timeout: 20000 });
  const paired = await page.locator('.cb-card article').count();
  if (paired !== 2) throw new Error(`Expected two managed passkeys, received ${paired}`);
  await page.screenshot({ path: 'test-results/profile-passkeys.png', fullPage: false });
  await page.getByRole('button', { name: 'Passkey intrekken' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const remaining = await page.locator('.cb-card article').count();
  if (remaining !== 1) throw new Error(`Expected one passkey after revoke, received ${remaining}`);
  if (!(await page.getByRole('button', { name: 'Passkey intrekken' }).isDisabled()))
    throw new Error('Last passkey must not be removable');
  console.log('PASSKEY_RECOVERY_OK add=2 revoke=1 last=protected');

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  const mobilePage = await mobile.newPage();
  mobilePage.on('pageerror', (error) => errors.push(`mobile page: ${error.message}`));
  await mobilePage.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await mobilePage.waitForTimeout(4500);
  await mobilePage.screenshot({ path: 'test-results/login-mobile.png', fullPage: true });
  await mobilePage.goto(base, { waitUntil: 'networkidle' });
  await mobilePage.waitForTimeout(4500);
  await mobilePage.screenshot({ path: 'test-results/landing-mobile.png', fullPage: false });
} finally {
  // Never remove anything except this run's fresh, synthetic account.
  try {
    const me = await context.request.get(`${base}/api/auth/me`);
    if (me.ok() && (await me.json()).user?.email === testLogin) {
      const result = await context.request.post(`${base}/api/privacy/delete`, {
        data: { confirm: 'VERWIJDEREN' },
      });
      if (!result.ok()) errors.push('Test account cleanup failed');
    }
  } finally {
    await browser.close();
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 2;
} else {
  console.log('VISUAL_AND_CONSOLE_OK');
}
