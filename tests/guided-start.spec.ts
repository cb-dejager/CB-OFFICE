import { expect, test } from "@playwright/test";

async function acceptCookies(page: import("@playwright/test").Page) {
  const accept = page.getByRole("button", { name: "Akkoord" });
  if (await accept.isVisible()) await accept.click();
}

test("guest can explore honest guided choices and open the free form tool", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/start");
  await acceptCookies(page);
  await expect(page.getByRole("heading", { name: "Minder stress van je post." })).toBeVisible();
  await expect(page.getByText(/De formuliertool is beschikbaar zonder account/)).toBeVisible();
  await page.getByRole("button", { name: "Start direct (zonder account)" }).click();
  await expect(page.getByRole("heading", { name: /Ik sta voor je klaar/ })).toBeVisible();
  await page.locator(".guided-choice").filter({ hasText: "Brief" }).click();
  const dialog = page.getByRole("dialog", { name: "Hoe wil je beginnen?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Bestellen via deze nieuwe functie is nog niet mogelijk.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Eigen brief uploaden/ })).toHaveAttribute("href", "/login?next=%2Fbrief-upload");
  await expect(dialog.getByRole("link", { name: /Brief opstellen/ })).toHaveAttribute("href", "/login?next=%2Fgenerator%3Fmode%3Dletter");
  await expect(dialog.getByRole("link", { name: /Een sjabloon kiezen/ })).toHaveAttribute("href", "/login?next=%2Fsjablonen");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".guided-choice").filter({ hasText: "Brief" })).toBeFocused();
  await page.locator(".guided-choice").filter({ hasText: "Formulier" }).click();
  const form = page.getByRole("dialog", { name: "Formulier voorbereiden" });
  await expect(form.getByRole("link", { name: /Start zonder account/ })).toHaveAttribute("href", "/gratis");
  await form.getByRole("link", { name: /Start zonder account/ }).click();
  await expect(page).toHaveURL(/\/gratis$/);
});

test("parcel exploration never claims or submits a quote", async ({ page }) => {
  await page.goto("/start"); await acceptCookies(page);
  await page.getByRole("button", { name: "Start direct (zonder account)" }).click();
  await page.locator(".guided-choice").filter({ hasText: "Anders / Pakket" }).click();
  const sheet = page.getByRole("dialog", { name: "Ander formaat of pakket" });
  await expect(sheet.getByText(/automatische pakkettarieven zijn nog niet beschikbaar/)).toBeVisible();
  await expect(sheet.getByText(/geen tarief berekend/)).toBeVisible();
  await sheet.getByRole("button", { name: "Brievenbuspakje" }).click();
  await expect(sheet.getByLabel("Lengte (cm)")).toHaveValue("32");
  await expect(sheet.getByLabel("Gewicht (g)")).toHaveValue("500");
  await expect(sheet.getByRole("button", { name: /betalen|bestellen|tarief berekenen/i })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Begrepen" }).click();
  await expect(sheet).toHaveCount(0);
});

test("guest dock protects personal routes and German copy remains usable", async ({ page }) => {
  await page.goto("/start"); await acceptCookies(page);
  const dock = page.getByRole("navigation", { name: "Hoofdnavigatie" });
  await expect(dock.getByRole("link", { name: "Mijn Post" })).toHaveAttribute("href", "/login?next=%2Fmijn-post");
  await expect(dock.getByRole("link", { name: "Termijnen" })).toHaveAttribute("href", "/login?next=%2Fagenda");
  await expect(dock.getByRole("link", { name: "Dossier" })).toHaveAttribute("href", "/login?next=%2Fdossier");
  await page.getByRole("button", { name: "Duits" }).click();
  await expect(page.getByRole("heading", { name: /Weniger Stress mit Ihrer Post/ })).toBeVisible();
  await page.getByRole("button", { name: "Direkt starten" }).click();
  await expect(page.getByRole("heading", { name: /Was möchten Sie vorbereiten/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Fristen" })).toBeVisible();
});

test("signed-in dock leads to existing dossier, agenda and orders", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } })).status()).toBe(200);
  await page.goto("/start"); await acceptCookies(page);
  await expect(page.getByRole("heading", { name: /Ik sta voor je klaar/ })).toBeVisible();
  const dock = page.getByRole("navigation", { name: "Hoofdnavigatie" });
  await dock.getByRole("link", { name: "Dossier" }).click();
  await expect(page).toHaveURL(/\/dossier$/);
  await expect(page.getByRole("heading", { name: "Jouw dossier" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Mijn profiel/ })).toHaveAttribute("href", "/profiel");
  await expect(page.getByRole("link", { name: /Cliëntprofielen/ })).toHaveAttribute("href", "/clienten");
  await expect(page.getByRole("link", { name: /Admin/ }).last()).toHaveAttribute("href", "/admin");
  await page.getByRole("navigation", { name: "Hoofdnavigatie" }).getByRole("link", { name: "Termijnen" }).click();
  await expect(page).toHaveURL(/\/agenda$/);
  await page.getByRole("navigation", { name: "Hoofdnavigatie" }).getByRole("link", { name: "Mijn Post" }).click();
  await expect(page).toHaveURL(/\/mijn-post$/);
  await expect(page.getByRole("heading", { name: "Mijn Post" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bestellingen" })).toBeVisible();
});

for (const size of [{ width: 320, height: 700 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  test(`guided layout scrolls without horizontal overflow at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size); await page.goto("/start"); await acceptCookies(page);
    await page.getByRole("button", { name: "Start direct (zonder account)" }).click();
    await expect(page.locator(".guided-choice")).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator(".guided-choice").last().scrollIntoViewIfNeeded();
    await expect(page.locator(".guided-choice").last()).toBeVisible();
  });
}

test("Mijn Post shows the three existing collections and handles an unavailable API", async ({ page }) => {
  expect((await page.request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } })).status()).toBe(200);
  await page.route("**/api/letters", (route) => route.fulfill({ json: { items: [{ id: "letter-example", title: "Briefvoorbeeld", status: "draft", updatedAt: "2026-01-01T00:00:00Z" }] } }));
  await page.route("**/api/letter-drafts", (route) => route.fulfill({ json: { items: [{ id: "upload-example", filename: "eigen-brief.pdf", createdAt: "2026-01-01T00:00:00Z" }] } }));
  await page.route("**/api/orders", (route) => route.fulfill({ json: { items: [{ id: "order-example", snapshot: { title: "Mijn zending" }, status: "sent", trackingCode: "synthetic", createdAt: "2026-01-01T00:00:00Z" }] } }));
  await page.goto("/mijn-post"); await acceptCookies(page);
  await expect(page.getByText("Briefvoorbeeld")).toBeVisible();
  await expect(page.getByText("eigen-brief.pdf")).toBeVisible();
  await expect(page.getByText("Mijn zending")).toBeVisible();
  await expect(page.getByText(/Track & trace beschikbaar/)).toBeVisible();
  await expect(page.getByText(/Voorlopige concepten, nog geen bestellingen/)).toBeVisible();
  await page.unroute("**/api/letter-drafts");
  await page.route("**/api/letter-drafts", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await page.reload();
  await expect(page.getByText("Laden mislukt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
});
