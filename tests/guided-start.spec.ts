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

  await expect(page.getByRole("heading", { level: 1, name: "Wat wil je doen?" })).toBeVisible();
  await expect(page.getByText("Kies wat bij jou past. Jij houdt de controle: zonder jouw akkoord gaat er niets op de post.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ik sta voor je klaar. Wat wil je voorbereiden?" })).toHaveCount(0);

  const alternatives = page.locator(".guided-choice");
  await expect(alternatives).toHaveCount(4);
  await expect(alternatives.nth(0)).toContainText("Ik heb een brief gekregen");
  await expect(alternatives.nth(0)).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter%26intent%3Dreply");
  await expect(alternatives.nth(1)).toContainText("Ik wil een brief schrijven");
  await expect(alternatives.nth(1)).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter%26intent%3Dwrite");
  await expect(alternatives.nth(2)).toContainText("Ik wil een brief laten versturen");
  await expect(alternatives.nth(2)).toHaveAttribute("href", "/bestellen");
  await expect(alternatives.nth(2)).toContainText("Wij printen hem en geven hem af bij de post");
  await expect(alternatives.nth(2)).toContainText("nu alleen naar Duitsland");
  await expect(alternatives.nth(3)).toContainText("Ik wil een formulier invullen");
  await expect(alternatives.nth(3)).toHaveAttribute("href", "/gratis");
  await expect(page.getByRole("link", { name: /Bekijk de voorbeeldbrieven/ })).toHaveAttribute("href", "/login?next=%2Fsjablonen");
  await expect(page.getByText("Anders / Pakket")).toHaveCount(0);

  const mobileTabs = page.getByRole("navigation", { name: "Snelle navigatie" });
  await expect(mobileTabs.getByRole("link")).toHaveCount(3);
  await expect(mobileTabs.getByRole("link", { name: "Start" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Formulier" })).toHaveAttribute("href", "/gratis");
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
  await expect(tabBar.getByRole("link", { name: "Start" })).toBeVisible();
});

test("guest can open the public form tool without an account", async ({ page }) => {
  await page.goto("/start");
  await acceptCookies(page);
  await page.locator(".guided-choice").filter({ hasText: "Ik wil een formulier invullen" }).click();
  await expect(page).toHaveURL(/\/gratis$/);
  await expect(page.getByRole("main")).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
});

test("signed-in start opens the PDF preview with an explicit continuation to guest checkout", async ({ page }) => {
  await signInDemo(page);
  test.setTimeout(120_000);
  // Compile /bestellen (including the wizard's client chunks) in the browser before
  // the click transition; a plain request does not build client JS in dev mode.
  await page.goto("/bestellen");
  await expect(page.getByRole("heading", { level: 1, name: "Upload. Controleer. Verstuur." })).toBeVisible({ timeout: 60_000 });
  await page.goto("/start");
  await acceptCookies(page);
  const alternatives = page.locator(".guided-choice");
  await expect(alternatives.nth(2)).toContainText("Ik wil een brief laten versturen");
  await expect(alternatives.nth(2)).toHaveAttribute("href", "/bestellen");
  await expect(alternatives.nth(2)).toContainText("Wij printen hem en geven hem af bij de post");
  await alternatives.nth(2).click();
  await expect(page).toHaveURL(/\/bestellen$/);
  await expect(page.getByRole("heading", { level: 1, name: "Upload. Controleer. Verstuur." })).toBeVisible({ timeout: 30_000 });
});

test("German copy and mobile tabs keep the direct PDF order visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);
  await page.getByRole("button", { name: "Duits" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Was möchten Sie tun?" })).toBeVisible();
  await expect(page.getByText("Wählen Sie, was zu Ihnen passt. Sie behalten die Kontrolle: Ohne Ihre Zustimmung geht nichts auf die Post.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ich möchte einen Brief versenden lassen" })).toHaveAttribute("href", "/bestellen");
  await expect(page.locator(".guided-choice").nth(2)).toContainText("Wir drucken ihn und übergeben ihn der Post");
  await expect(page.locator(".guided-choice").nth(2)).toContainText("derzeit nur nach Deutschland");
  const mobileTabs = page.getByRole("navigation", { name: "Schnellnavigation" });
  await expect(mobileTabs.getByRole("link")).toHaveCount(3);
  await expect(mobileTabs.getByRole("link", { name: "Start" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Formular" })).toHaveAttribute("href", "/gratis");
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
    await expect(page.getByRole("heading", { level: 1, name: "Wat wil je doen?" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Wat wil je doen?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ik wil een brief laten versturen" })).toBeVisible();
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
  await expect(mobileTabs.getByRole("link", { name: "Start" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await mobileTabs.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(/\/dossier$/);
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Uitloggen" })).toBeVisible();
  await expect(mobileTabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");

  await mobileTabs.getByRole("link", { name: "Mijn Post" }).click();
  await expect(page).toHaveURL(/\/mijn-post$/);
  await expect(page.getByRole("heading", { name: "Openstaande termijnen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bekijk agenda" })).toHaveAttribute("href", "/agenda");

  await page.goto("/brief-upload");
  await expect(page.getByText("Nog geen bestand gekozen")).toBeVisible();
  await expect(mobileTabs.getByRole("link", { name: "Mijn Post" })).toHaveAttribute("aria-current", "page");
  await expect(mobileTabs.getByRole("link", { name: "Start" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the writing shortcut starts at the blank-letter action instead of a second welcome page", async ({ page }) => {
  await signInDemo(page);
  await page.goto("/generator?mode=letter&intent=write");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Zelf een brief schrijven" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Begin met schrijven" })).toBeEnabled();
  await expect(page.getByRole("link", { name: /Liever een voorbeeldbrief/ })).toHaveAttribute("href", /\/sjablonen/);
});

test("checkout hides workspace navigation to avoid competing controls", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInDemo(page);
  await page.goto("/checkout");
  await acceptCookies(page);
  await expect(page.getByRole("link", { name: "Terug" })).toHaveAttribute("href", "/mijn-post");
  await expect(page.locator(".mobile-tabbar")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Menu" })).toHaveCount(0);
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
  await expect(page.getByText("nog niet besteld of verstuurd")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Openstaande termijnen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bekijk agenda" })).toHaveAttribute("href", "/agenda");

  await page.unroute("**/api/letter-drafts");
  await page.route("**/api/letter-drafts", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await page.reload();
  await expect(page.getByText("Laden mislukt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
});
