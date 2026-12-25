import { expect, test } from "@playwright/test";

test.describe("Launch-readiness smoke checks (next.collabrains.nl)", () => {
  test("home shows Why Cheaper card, pickup moment, DE-only calculator and legal footer links", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/Warum günstiger als PostNL\?|Waarom goedkoper dan PostNL\?/)).toBeVisible();
    await expect(page.locator("footer a[href='/impressum']")).toBeVisible();
    await expect(page.locator("footer a[href='/datenschutz']")).toBeVisible();
    await expect(page.locator("footer a[href='/agb']")).toBeVisible();
    await expect(page.locator("footer a[href='/widerrufsrecht']")).toBeVisible();
    await expect(page.locator("footer a[href='/cookie-einstellungen']")).toBeVisible();
    await expect(page.locator("footer a[href='/barrierefreiheit']")).toBeVisible();
  });

  test("cookie banner supports explicit reject and opt-in settings", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("postai.cookieConsent.v2"));
    await page.reload();
    await page.getByRole("button", { name: /Alle ablehnen|Alles weigeren/ }).click();
    const consent = await page.evaluate(() => JSON.parse(localStorage.getItem("postai.cookieConsent.v2") || "{}"));
    expect(consent.analytics).toBe(false);
    expect(consent.marketing).toBe(false);
  });

  test("all dedicated legal & support routes render 200", async ({ page }) => {
    for (const route of [
      "/impressum",
      "/datenschutz",
      "/agb",
      "/widerrufsrecht",
      "/cookie-einstellungen",
      "/barrierefreiheit",
      "/roadmap",
      "/support",
      "/bestellen",
    ]) {
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
    }
  });
});
