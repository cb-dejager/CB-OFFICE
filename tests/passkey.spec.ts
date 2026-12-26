import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { testDatabaseUrl } from "./global-setup";

test("passkey-only sign-up and discoverable zero-field login work end to end", async ({
  page,
}) => {
  const email = `passkey-e2e-${randomUUID()}@example.invalid`;

  // A virtual authenticator lets headless Chromium run the real WebAuthn
  // ceremonies (create + get) without platform biometrics.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  try {
    await page.goto("/login", { waitUntil: "domcontentloaded" });

    // Login tab is strictly passkey-only: no password or email fields.
    await expect(page.getByRole("heading", { name: "Welkom terug" })).toBeVisible();
    await expect(page.locator("#auth-password")).toHaveCount(0);
    await expect(page.locator("#auth-email")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Inloggen met passkey" })).toBeVisible();

    // Switch to Nieuw account tab: retry if the initial click fires before hydration finishes.
    await expect(async () => {
      await page.getByRole("tab", { name: "Nieuw account" }).click();
      await expect(page.locator("#auth-name")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator("#auth-password")).toHaveCount(0);
    await page.locator("#auth-name").fill("Sanne");
    await page.locator("#auth-email").fill(email);
    await page.getByRole("button", { name: "Passkey aanmaken" }).click();

    await expect(page).toHaveURL(/\/mijn-post/);
    await expect(page.getByText("Welkom terug, Sanne")).toBeVisible();

    // Authenticators can report multiple transports; preserve them as separate values.
    const pool = new Pool({ connectionString: testDatabaseUrl() });
    try {
      await pool.query(
        "UPDATE webauthn_credentials SET transports = $1 WHERE user_id = (SELECT id FROM users WHERE email = $2)",
        ["internal,hybrid", email],
      );
    } finally {
      await pool.end();
    }
    const scopedOptions = await page.request.post("/api/auth/passkey/login/options", {
      data: { email },
    });
    expect((await scopedOptions.json()).options.allowCredentials[0].transports).toEqual([
      "internal",
      "hybrid",
    ]);

    // Sign out and exercise discoverable zero-field passkey login.
    await page.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    });
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#auth-email")).toHaveCount(0);
    await page.getByRole("button", { name: "Inloggen met passkey" }).click();
    await expect(page).toHaveURL(/\/mijn-post/);
    await expect(page.getByText("Welkom terug, Sanne")).toBeVisible();
  } finally {
    await cdp
      .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
      .catch(() => {});
  }
});

test("discoverable login options omit allowCredentials while scoped options check existence", async ({
  request,
}) => {
  const discoverable = await request.post("/api/auth/passkey/login/options", {
    data: {},
  });
  expect(discoverable.status()).toBe(200);
  const discoverableBody = await discoverable.json();
  expect(discoverableBody.available).toBe(true);
  expect(discoverableBody.options.allowCredentials).toBeUndefined();

  const demo = await request.post("/api/auth/passkey/login/options", {
    data: { email: "demo@postai.app" },
  });
  expect(demo.status()).toBe(200);
  expect((await demo.json()).available).toBe(false);

  const ghost = await request.post("/api/auth/passkey/login/options", {
    data: { email: `ghost-${randomUUID()}@example.invalid` },
  });
  expect(ghost.status()).toBe(200);
  expect((await ghost.json()).available).toBe(false);
});

test("mobile sign-in uses focused app chrome and stays within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Welkom terug" })).toBeVisible();
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.locator(".auth-app-header")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
