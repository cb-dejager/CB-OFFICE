import { expect, test } from "@playwright/test";

async function acceptCookies(page: import("@playwright/test").Page) {
  const accept = page.getByRole("button", { name: /^(Akkoord|Akzeptieren)$/ });
  if (await accept.isVisible()) await accept.click();
}

async function signInDemo(page: import("@playwright/test").Page) {
  const response = await page.request.post("/api/auth/login", {
    data: { email: "demo@postai.app", password: "demo1234" },
  });
  expect(response.status()).toBe(200);
}

test("guest starts at the new guided welcome and sees four alternatives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);

  await expect(page.getByRole("heading", { level: 1, name: "Jouw post. Slim geregeld." })).toBeVisible();
  await expect(page.getByText("Upload je document, controleer alles zelf en bevestig pas als jij er klaar voor bent.")).toBeVisible();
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

  const mobileTabs = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(mobileTabs.getByRole("link")).toHaveCount(3);
  await expect(mobileTabs.getByRole("link", { name: "Versturen" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Gratis tool" })).toHaveAttribute("href", "/gratis");
  await expect(mobileTabs.getByRole("link", { name: "Inloggen" })).toHaveAttribute("href", "/login");
});

test("mobile tab bar has its own space and never covers start content", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);

  const tabBar = page.locator(".mobile-tabbar");
  const scrollArea = page.locator(".guided-shell");
  await expect(tabBar).toBeVisible();
  const inspectLayout = () => page.evaluate(() => {
    const shell = document.querySelector(".guided-shell")!.getBoundingClientRect();
    const rect = document.querySelector(".mobile-tabbar")!.getBoundingClientRect();
    return {
      position: getComputedStyle(document.querySelector(".mobile-tabbar")!).position,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      contentBottom: shell.bottom,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    };
  });
  const initial = await inspectLayout();
  expect(initial.position).not.toBe("fixed");
  expect(initial.left).toBeGreaterThanOrEqual(0);
  expect(initial.right).toBeLessThanOrEqual(initial.viewportWidth);
  expect(initial.contentBottom).toBeLessThanOrEqual(initial.top);
  expect(initial.bottom).toBeLessThanOrEqual(initial.viewportHeight);

  await scrollArea.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }));
  const scrolled = await inspectLayout();
  expect(scrolled.contentBottom).toBeLessThanOrEqual(scrolled.top);
  await expect(tabBar.getByRole("link", { name: "Versturen" })).toBeVisible();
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

test("German copy and mobile tabs keep the direct PDF order visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);
  await page.getByRole("button", { name: "Duits" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ihre Post. Einfach geregelt." })).toBeVisible();
  await expect(page.getByText("Laden Sie Ihr Dokument hoch, prüfen Sie alles selbst und bestätigen Sie erst, wenn Sie bereit sind.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Dokument hochladen" })).toHaveAttribute("href", "/bestellen");
  await expect(page.locator("#guided-upload-status")).toContainText("Bestellen Sie Ihr eigenes PDF ohne Konto");
  await expect(page.locator("#guided-upload-status")).toContainText("Sie prüfen zuerst jede Seite");
  const mobileTabs = page.getByRole("navigation", { name: "Schnellnavigation" });
  await expect(mobileTabs.getByRole("link")).toHaveCount(3);
  await expect(mobileTabs.getByRole("link", { name: "Senden" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Gratis-Tool" })).toHaveAttribute("href", "/gratis");
  await expect(mobileTabs.getByRole("link", { name: "Anmelden" })).toHaveAttribute("href", "/login");
});

for (const size of [
  { width: 320, height: 700 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]) {
  test(`direct start and responsive navigation fit at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/start");
    await acceptCookies(page);
    await expect(page.getByRole("link", { name: "Document uploaden" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (size.width >= 1024) {
      await expect(page.getByRole("navigation", { name: "Hoofdmenu" }).getByRole("link")).toHaveCount(3);
      await expect(page.locator(".mobile-tabbar")).toBeHidden();
    } else {
      await expect(page.getByRole("navigation", { name: "Snelle navigatie" }).getByRole("link")).toHaveCount(3);
      await expect(page.getByRole("navigation", { name: "Hoofdmenu" })).toBeHidden();
      const reservedSpace = await page.evaluate(() => ({
        contentBottom: document.querySelector(".guided-shell")!.getBoundingClientRect().bottom,
        dockTop: document.querySelector(".mobile-tabbar")!.getBoundingClientRect().top,
      }));
      expect(reservedSpace.contentBottom).toBeLessThanOrEqual(reservedSpace.dockTop);
    }
  });
}

test("landing call-to-action labels stay inside their buttons at every target width", async ({ page }) => {
  await page.goto("/");
  await acceptCookies(page);

  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
    for (const locale of ["nl", "de"] as const) {
      const languageSwitch = page.getByRole("group").first();
      const languageButton = languageSwitch.getByRole("button").nth(locale === "nl" ? 0 : 1);
      await languageButton.click();
      await expect(languageButton).toHaveAttribute("aria-pressed", "true");
      await acceptCookies(page);
      const clippedLabels = await page.locator(
        'section[aria-labelledby="post-title"] [class*="__actions"] > a, section[aria-labelledby="post-title"] [class*="__actions"] > button, section[aria-labelledby="post-title"] [class*="__pdfOfferCta"]',
      ).evaluateAll((elements) => elements.flatMap((element) => {
        const bounds = element.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const outside: string[] = [];
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (
              rect.width && rect.height &&
              (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
               rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)
            ) outside.push(node.textContent.trim());
          }
        }
        if (element.scrollWidth > element.clientWidth + 2 || element.scrollHeight > element.clientHeight + 2) {
          outside.push("button content exceeds its scroll box");
        }
        return outside.map((text) => ({ label: element.textContent?.trim(), text }));
      }));
      expect(clippedLabels, `${locale} CTA clipping at ${width}px`).toEqual([]);
    }
  }
});

test("reduced-motion preference keeps the direct start usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/start");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Jouw post. Slim geregeld." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Document uploaden" })).toBeVisible();
});

test("mobile workspace exposes a fixed tab bar with the main account routes", async ({ page }) => {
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
  const mobileTabs = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(mobileTabs.getByRole("link")).toHaveCount(4);
  await expect(mobileTabs.getByRole("link", { name: "Versturen" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await mobileTabs.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/dossier$/);
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Uitloggen" })).toBeVisible();
  await expect(mobileTabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");

  await mobileTabs.getByRole("link", { name: "Mijn Post" }).click();
  await expect(page).toHaveURL(/\/mijn-post$/);
  await expect(page.getByRole("heading", { name: "Termijnen & herinneringen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agenda openen" })).toHaveAttribute("href", "/agenda");

  await page.goto("/brief-upload");
  await expect(page.getByText("Nog geen bestand gekozen")).toBeVisible();
  await expect(mobileTabs.getByRole("link", { name: "Versturen" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Mijn Post" })).toBeVisible();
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

test("checkout hides workspace navigation to avoid competing controls", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInDemo(page);
  await page.goto("/checkout");
  await acceptCookies(page);
  await expect(page.getByRole("link", { name: "Terug" })).toHaveAttribute("href", "/mijn-post");
  await expect(page.locator(".mobile-tabbar")).toHaveCount(0);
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
