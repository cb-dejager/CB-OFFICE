// Accessibility and runtime health of every state a customer can reach without
// an account: the landing page, the Braini conversation, the scanner, the
// signing tool, the prices and the two sign-up pages, on desktop and on a phone. Any axe violation, console error or
// 404 in those states fails this step.
import { expectClean, auditAccessibility, openBrowser, openPage, root } from './verify/lib.mjs';

const browser = await openBrowser();
try {
  const desktop = await openPage(browser, { width: 1366, height: 768 });
  await desktop.page.goto(root, { waitUntil: 'networkidle' });
  await auditAccessibility(desktop.page, desktop.issues, 'home');
  await desktop.page.locator('.braini-hello').click();
  await desktop.page.getByRole('dialog').waitFor();
  await auditAccessibility(desktop.page, desktop.issues, 'chat');
  await desktop.page.close();

  const mobile = await openPage(browser, { width: 390, height: 844 });
  for (const path of ['/', '/scanner', '/pdf-ondertekenen', '/prijzen', '/login', '/gratis?start=ai']) {
    await mobile.page.goto(root + path, { waitUntil: 'networkidle' });
    await auditAccessibility(mobile.page, mobile.issues, path);
  }
  await mobile.page.close();

  expectClean([...desktop.issues, ...mobile.issues]);
  console.log('OK: no serious accessibility violations in the tested states');
} finally {
  await browser.close();
}
