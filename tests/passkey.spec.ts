import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { testDatabaseUrl } from "./global-setup";

test("unknown e-mail signs up with a passkey and only then asks the first name", async ({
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
    // Compile the email-check route before mounting the interactive page; Next
    // dev can HMR-refresh the login form on its first request.
    const warmup = await page.request.post("/api/auth/passkey/email-check", {
      data: { email },
    });
    expect(warmup.status()).toBe(200);
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    const continueButton = page.getByRole("button", { name: "Verder" });
    await expect(continueButton).toBeEnabled();
    await page.locator("#auth-email").fill(email);
    await expect(continueButton).toBeEnabled();
    await page.locator("form button[type=submit]").click();

    // Unknown e-mail → the multi-step sign-up overlay.
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Account aanmaken" })).toBeVisible();

    // A failed preparation is recoverable, and the final tap does not fetch
    // another challenge before calling the authenticator.
    let preparationRequests = 0;
    await page.route("**/api/auth/passkey/register/options", async (route) => {
      preparationRequests++;
      if (preparationRequests === 1) {
        await route.fulfill({ status: 503, json: { error: "generic" } });
      } else {
        await route.continue();
      }
    });
    await dialog.getByRole("button", { name: "Passkey voorbereiden" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByRole("button", { name: "Passkey voorbereiden" }).click();
    await expect(dialog.getByRole("button", { name: "Passkey instellen" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Passkey instellen" }).click();
    expect(preparationRequests).toBe(2);

    // Step 2: only after the passkey exists does the casual first-name
    // question appear — it feeds the dashboard greeting and mail salutation.
    await expect(dialog.getByRole("heading", { name: "Hoe heet je?" })).toBeVisible();
    await dialog.locator("#signup-first-name").fill("Sanne");
    await dialog.getByRole("button", { name: "Opslaan", exact: true }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Welkom terug, Sanne" })).toBeVisible();
    // Authenticators can report multiple transports; preserve them as separate values.
    const pool = new Pool({ connectionString: testDatabaseUrl() });
    try {
      await pool.query("UPDATE webauthn_credentials SET transports = $1 WHERE user_id = (SELECT id FROM users WHERE email = $2)", ["internal,hybrid", email]);
    } finally {
      await pool.end();
    }
    const options = await page.request.post("/api/auth/passkey/login/options", { data: { email } });
    expect((await options.json()).options.allowCredentials[0].transports).toEqual(["internal", "hybrid"]);

    // Sign out and exercise the real assertion ceremony, not just registration.
    await page.evaluate(async () => { await fetch("/api/auth/logout", { method: "POST" }); });
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    const passkeyContinueButton = page.getByRole("button", { name: "Verder" });
    await expect(passkeyContinueButton).toBeEnabled();
    await page.locator("#auth-email").fill(email);
    await passkeyContinueButton.click();
    const loginButton = page.getByRole("button", { name: "Inloggen met je passkey" });
    await expect(loginButton).toBeEnabled();
    await loginButton.click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Welkom terug, Sanne" })).toBeVisible();
  } finally {
    await cdp
      .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
      .catch(() => {});
  }
});

test("passkey sign-in options only exist for known accounts with a passkey", async ({
  request,
}) => {
  const unknown = await request.post("/api/auth/passkey/email-check", {
    data: { email: `nobody-${randomUUID()}@example.invalid` },
  });
  expect(unknown.status()).toBe(200);
  expect(await unknown.json()).toEqual({ exists: false, hasPasskey: false });

  const demo = await request.post("/api/auth/passkey/email-check", {
    data: { email: "demo@postai.app" },
  });
  expect(demo.status()).toBe(200);
  expect(await demo.json()).toEqual({ exists: true, hasPasskey: false });

  // No passkey registered yet → the form falls back to the password step.
  const options = await request.post("/api/auth/passkey/login/options", {
    data: { email: "demo@postai.app" },
  });
  expect(options.status()).toBe(200);
  expect((await options.json()).available).toBe(false);

  const ghost = await request.post("/api/auth/passkey/login/options", {
    data: { email: `ghost-${randomUUID()}@example.invalid` },
  });
  expect(ghost.status()).toBe(200);
  expect((await ghost.json()).available).toBe(false);
});

test("a password account is offered a passkey on the dashboard", async ({ page }) => {
  const email = `legacy-e2e-${randomUUID()}@example.invalid`;
  const password = randomUUID();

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
    // Legacy register form (kept for direct sign-up links and existing tests).
    await page.goto("/login?mode=register", { waitUntil: "domcontentloaded" });
    const registerButton = page.getByRole("button", { name: "Account aanmaken" });
    await expect(registerButton).toBeEnabled();
    await page.locator("#auth-name").fill("Legacy Tester");
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill(password);
    await page.getByRole("button", { name: "Account aanmaken" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Password-era account → the progressive passkey nudge.
    const prompt = page.getByText("Inloggen met één tik", { exact: true });
    await expect(prompt).toBeVisible();
    await page.getByRole("button", { name: "Passkey voorbereiden" }).click();
    await expect(page.getByRole("button", { name: "Passkey instellen" })).toBeEnabled();
    await page.getByRole("button", { name: "Passkey instellen" }).click();
    await expect(
      page.getByText("Klaar! De volgende keer log je in met je passkey.", { exact: true }),
    ).toBeVisible();

    // With the credential stored the nudge disappears on the next visit.
    await page.reload();
    await expect(page.getByText("Inloggen met één tik", { exact: true })).toHaveCount(0);
  } finally {
    await cdp
      .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
      .catch(() => {});
  }
});

test("mobile sign-in uses focused app chrome and stays within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Welkom terug" })).toBeVisible();
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.locator(".auth-app-header")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
