import { expect, test } from "@playwright/test";

async function acceptCookies(page: import("@playwright/test").Page) {
  const accept = page.getByRole("button", { name: "Akkoord" });
  if (await accept.isVisible()) await accept.click();
}

async function signInDemo(page: import("@playwright/test").Page) {
  const response = await page.request.post("/api/auth/login", {
    data: { email: "demo@postai.app", password: "demo1234" },
  });
  expect(response.status()).toBe(200);
}

test("guest starts at the public PDF ordering flow and sees four alternatives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);

  await expect(page.getByRole("heading", { level: 1, name: "Wat wil je versturen?" })).toBeVisible();
  await expect(page.getByText("Upload je document. Wij printen en versturen het voor je.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ik sta voor je klaar. Wat wil je voorbereiden?" })).toHaveCount(0);
  const upload = page.getByRole("link", { name: "Document uploaden" });
  await expect(upload).toHaveAttribute("href", "/bestellen");
  await expect(page.locator("#guided-upload-status")).toContainText("Bestel je eigen PDF zonder account");
  await expect(page.locator("#guided-upload-status")).toContainText("controleert eerst elke pagina");

  const alternatives = page.locator(".guided-choice");
  await expect(alternatives).toHaveCount(4);
  await expect(alternatives.nth(0)).toContainText("Zelf een brief schrijven");
  await expect(alternatives.nth(0)).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter%26intent%3Dwrite");
  await expect(alternatives.nth(1)).toContainText("Een brief beantwoorden met AI");
  await expect(alternatives.nth(1)).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter%26intent%3Dreply");
  await expect(alternatives.nth(2)).toHaveAttribute("href", "/login?next=%2Fsjablonen");
  await expect(alternatives.nth(3)).toContainText("Een formulier invullen");
  await expect(alternatives.nth(3)).toHaveAttribute("href", "/gratis");
  await expect(page.getByText("Anders / Pakket")).toHaveCount(0);

  const quickNavButton = page.getByRole("button", { name: "Snelle navigatie openen" });
  await expect(quickNavButton).toHaveAttribute("aria-expanded", "false");
  await quickNavButton.click();
  const quickNav = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(quickNav.getByRole("link")).toHaveCount(3);
  await expect(quickNav.getByRole("link", { name: "Nieuwe brief" })).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter%26intent%3Dwrite");
  await expect(quickNav.getByRole("link", { name: "Document uploaden" })).toHaveAttribute("href", "/bestellen");
  await expect(quickNav.getByRole("link", { name: "Mijn Post" })).toHaveAttribute("href", "/login?next=%2Fmijn-post");
  await expect(quickNav.getByText("Houd de knop vast en sleep om hem te verplaatsen.")).toBeVisible();
});

test("mobile quick navigation opens context actions and remembers a long-press drag", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);

  const button = page.getByRole("button", { name: "Snelle navigatie openen" });
  await expect(button).toBeVisible();
  const before = await button.boundingBox();
  expect(before).not.toBeNull();
  const startX = before!.x + before!.width / 2;
  const startY = before!.y + before!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.waitForTimeout(420);
  await page.mouse.move(startX - 90, startY - 100);
  await page.mouse.up();

  const after = await button.boundingBox();
  expect(after).not.toBeNull();
  expect(after!.x).toBeLessThan(before!.x - 50);
  expect(after!.y).toBeLessThan(before!.y - 50);
  expect(after!.x).toBeGreaterThanOrEqual(0);
  expect(after!.y).toBeGreaterThanOrEqual(0);
  expect(after!.x + after!.width).toBeLessThanOrEqual(390);
  expect(after!.y + after!.height).toBeLessThanOrEqual(844);

  await page.reload();
  const restoredButton = page.getByRole("button", { name: "Snelle navigatie openen" });
  await expect.poll(async () => {
    const restored = await restoredButton.boundingBox();
    return Boolean(restored && Math.abs(restored.x - after!.x) < 3 && Math.abs(restored.y - after!.y) < 3);
  }).toBe(true);
  await restoredButton.click();
  await expect(page.getByRole("navigation", { name: "Snelle navigatie" }).getByRole("link", { name: "Document uploaden" })).toBeVisible();
});

test("guest can open the public form tool without an account", async ({ page }) => {
  await page.goto("/start");
  await acceptCookies(page);
  await page.locator(".guided-choice").filter({ hasText: "Een formulier invullen" }).click();
  await expect(page).toHaveURL(/\/gratis$/);
  await expect(page.getByRole("main")).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
});

test("signed-in start opens the PDF preview with an explicit continuation to guest checkout", async ({ page }) => {
  await signInDemo(page);
  await page.goto("/start");
  await acceptCookies(page);
  const upload = page.getByRole("link", { name: "Document uploaden" });
  await expect(upload).toHaveAttribute("href", "/brief-upload");
  await expect(page.locator("#guided-upload-status")).toContainText("Controleer de PDF in de voorbeeldpagina");
  await expect(page.locator("#guided-upload-status")).toContainText("er wordt niets automatisch verzonden");
  await upload.click();
  await expect(page).toHaveURL(/\/brief-upload$/);
  await expect(page.getByText(/de aparte bestelflow opent en daar expliciet betaalt/)).toBeVisible();
});

test("German copy keeps the direct-start promise and visible PDF-preview limitation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);
  await page.getByRole("button", { name: "Duits" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Was möchten Sie versenden?" })).toBeVisible();
  await expect(page.getByText("Laden Sie Ihr Dokument hoch. Wir drucken und versenden es für Sie.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Dokument hochladen" })).toHaveAttribute("href", "/bestellen");
  await expect(page.locator("#guided-upload-status")).toContainText("Bestellen Sie Ihr eigenes PDF ohne Konto");
  await expect(page.locator("#guided-upload-status")).toContainText("Sie prüfen zuerst jede Seite");
  const quickNavButton = page.getByRole("button", { name: "Schnellnavigation öffnen" });
  await quickNavButton.click();
  const quickNav = page.getByRole("navigation", { name: "Schnellnavigation" });
  await expect(quickNav.getByRole("link")).toHaveCount(3);
  await expect(quickNav.getByRole("link", { name: "Neuer Brief" })).toBeVisible();
  await expect(quickNav.getByRole("link", { name: "Dokument hochladen" })).toBeVisible();
  await expect(quickNav.getByRole("link", { name: "Meine Post" })).toBeVisible();
});

for (const size of [
  { width: 320, height: 700 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]) {
  test(`direct start and navigation fit at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/start");
    await acceptCookies(page);
    await expect(page.getByRole("link", { name: "Document uploaden" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (size.width >= 1024) {
      await expect(page.getByRole("navigation", { name: "Hoofdmenu" }).getByRole("link")).toHaveCount(3);
      await expect(page.getByRole("button", { name: "Snelle navigatie openen" })).toBeHidden();
    } else {
      await expect(page.getByRole("button", { name: "Snelle navigatie openen" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Hoofdmenu" })).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Snelle navigatie" })).toHaveCount(0);
    }
  });
}

test("reduced-motion preference keeps the direct start usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/start");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Wat wil je versturen?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Document uploaden" })).toBeVisible();
});

test("mobile workspace exposes context-specific floating navigation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await signInDemo(page);
  await page.goto("/generator?mode=letter&intent=reply");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Ontvangen brief beantwoorden" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Wat wil je doen?" })).toHaveCount(0);

  const appHeader = page.locator(".app-mobile-header");
  await expect(appHeader.getByRole("link", { name: "CollaBrains PostAI" })).toBeVisible();
  await expect(appHeader.getByRole("button", { name: "Meldingen openen" })).toBeVisible();
  await expect(appHeader.getByRole("button", { name: "Menu openen" })).toHaveCount(0);
  const quickNavButton = page.getByRole("button", { name: "Snelle navigatie openen" });
  await expect(quickNavButton).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("navigation", { name: "Snelle navigatie" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await quickNavButton.click();
  let quickNav = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(quickNav.getByRole("link")).toHaveCount(3);
  await quickNav.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/dossier$/);
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Uitloggen" })).toBeVisible();

  await quickNavButton.click();
  quickNav = page.getByRole("navigation", { name: "Snelle navigatie" });
  await quickNav.getByRole("link", { name: "Mijn Post" }).click();
  await expect(page).toHaveURL(/\/mijn-post$/);
  await expect(page.getByRole("heading", { name: "Termijnen & herinneringen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agenda openen" })).toHaveAttribute("href", "/agenda");

  await page.goto("/brief-upload");
  await expect(page.getByText("Nog geen bestand gekozen")).toBeVisible();
  await quickNavButton.click();
  quickNav = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(quickNav.getByRole("link", { name: "Mijn Post" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the writing shortcut starts at the blank-letter action instead of a second welcome page", async ({ page }) => {
  await signInDemo(page);
  await page.goto("/generator?mode=letter&intent=write");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Zelf een brief schrijven" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Blanco brief" })).toBeEnabled();
  await expect(page.getByRole("link", { name: /Ontvangen brief beantwoorden/ })).toHaveAttribute("href", "/generator?mode=letter&intent=reply");
});

test("checkout hides the floating navigation to avoid competing controls", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInDemo(page);
  await page.goto("/checkout");
  await acceptCookies(page);
  await expect(page.getByRole("link", { name: "Terug" })).toHaveAttribute("href", "/mijn-post");
  await expect(page.getByRole("button", { name: "Snelle navigatie openen" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Werkruimte" })).toHaveCount(0);
});

test("Mijn Post aggregates existing collections and provides a route to deadlines", async ({ page }) => {
  await signInDemo(page);
  await page.route("**/api/letters", (route) => route.fulfill({ json: { items: [{ id: "letter-example", title: "Briefvoorbeeld", status: "draft", updatedAt: "2026-01-01T00:00:00Z" }] } }));
  await page.route("**/api/letter-drafts", (route) => route.fulfill({ json: { items: [{ id: "upload-example", filename: "eigen-brief.pdf", createdAt: "2026-01-01T00:00:00Z" }] } }));
  await page.route("**/api/orders", (route) => route.fulfill({ json: { items: [{ id: "order-example", snapshot: { title: "Mijn zending" }, status: "sent", trackingCode: "synthetic", createdAt: "2026-01-01T00:00:00Z" }] } }));
  await page.goto("/mijn-post");
  await acceptCookies(page);
  await expect(page.getByText("Briefvoorbeeld")).toBeVisible();
  await expect(page.getByText("eigen-brief.pdf")).toBeVisible();
  await expect(page.getByText("Mijn zending")).toBeVisible();
  await expect(page.getByText(/Track & trace beschikbaar/)).toBeVisible();
  await expect(page.getByText(/Voorlopige concepten, nog geen bestellingen/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Termijnen & herinneringen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agenda openen" })).toHaveAttribute("href", "/agenda");

  await page.unroute("**/api/letter-drafts");
  await page.route("**/api/letter-drafts", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await page.reload();
  await expect(page.getByText("Laden mislukt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
});
