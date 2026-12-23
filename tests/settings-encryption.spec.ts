import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { systemSettings } from "../src/db/schema";
import { decryptStoredSecret } from "../src/lib/secure-settings";
import { invalidateSettingsCache } from "../src/lib/system-settings";

const baseURL = "http://localhost:3000";
// CI saw "read ECONNRESET" on a POST: do not reuse a socket the dev server may be closing.
test.use({ baseURL, extraHTTPHeaders: { connection: "close" } });

const localDatabase = ["localhost", "127.0.0.1"].includes(
  new URL(process.env.DATABASE_URL ?? "postgresql://absent").hostname,
);

test("admin settings encrypt provider secrets before database persistence", async ({
  request,
}) => {
  const password = process.env.ADMIN_PASSWORD;
  const encryptionKey = process.env.POSTAI_SETTINGS_ENCRYPTION_KEY;
  test.skip(
    !localDatabase ||
      !process.env.DATABASE_URL ||
      !password ||
      !encryptionKey,
    "Requires an isolated local DB plus test-only admin/encryption values",
  );
  try {
    expect((await request.get("/api/admin/settings")).status()).toBe(401);
    expect((await request.get("/api/admin/settings/postage-diagnostics")).status()).toBe(401);
    expect((await request.post("/api/admin/settings/postage-observation", { data: { jobId: "00000000-0000-4000-8000-000000000000" } })).status()).toBe(401);
    expect((await request.post("/api/admin/settings/test-deutsche-post")).status()).toBe(401);
    expect((await request.post("/api/admin/settings/test-internetmarke")).status()).toBe(401);
    expect((await request.post("/api/admin/settings/internetmarke-formats")).status()).toBe(401);
    expect((await request.post("/api/admin/settings/internetmarke-preview", { data: { productCode: 123 } })).status()).toBe(401);
    expect((await request.post("/api/admin/settings/deutsche-post-products")).status()).toBe(401);
    expect((await request.post("/api/admin/settings/deutsche-post-products/dry-run", { data: {} })).status()).toBe(401);
    expect((await request.patch("/api/admin/settings", { data: { deutschePostClientId: "not-authorized" } })).status()).toBe(401);
    const login = await request.post("/api/admin/login", {
      data: { password },
    });
    expect(login.status()).toBe(200);
    expect((await request.patch("/api/admin/settings", { data: { deutschePostClientId: "" } })).status()).toBe(200);
    expect((await request.post("/api/admin/settings/postage-observation", { data: { jobId: "bad", cartId: "untrusted" } })).status()).toBe(422);
    const missing = await request.post("/api/admin/settings/test-deutsche-post");
    expect(await missing.json()).toEqual({ success: false, reason: "not_configured" });
    expect(missing.headers()["cache-control"]).toContain("no-store");
    const missingCatalogue = await request.post("/api/admin/settings/deutsche-post-products");
    expect(await missingCatalogue.json()).toEqual({ success: false, reason: "not_configured" });
    expect(missingCatalogue.headers()["cache-control"]).toContain("no-store");
    const dryData = { externalId: "123", shipment: { weightG: 20, lengthMm: 235, widthMm: 125, heightMm: 5 } };
    const missingDryRun = await request.post("/api/admin/settings/deutsche-post-products/dry-run", { data: dryData });
    expect(await missingDryRun.json()).toEqual({ ok: false, reason: "not_configured" });
    expect(missingDryRun.headers()["cache-control"]).toContain("no-store");
    expect((await request.post("/api/admin/settings/deutsche-post-products/dry-run", { data: { ...dryData, shipment: { ...dryData.shipment, weightG: 0 } } })).status()).toBe(422);

    const values = {
      stripeSecretKey: "sk_test_synthetic_only",
      stripeWebhookSecret: "whsec_synthetic_only",
      smtpPass: "synthetic-smtp-password",
      deutschePostClientId: "synthetic-dp-client",
      deutschePostClientSecret: "synthetic-dp-secret",
      deutschePostUsername: "dp-user@example.invalid",
      deutschePostPassword: "synthetic-password",

    };
    const saved = await request.patch("/api/admin/settings", {
      data: {
        ...values,
        smtpHost: "smtp.example.invalid",
        mailFrom: "synthetic@example.invalid",
      },
    });
    expect(saved.status()).toBe(200);
    const savedText = await saved.text();
    for (const value of Object.values(values)) expect(savedText).not.toContain(value);
    const dto = JSON.parse(savedText);
    expect(dto.deutschePostClientIdConfigured).toBe(true);
    expect(dto.deutschePostClientSecretConfigured).toBe(true);
    expect(dto.deutschePostUsernameConfigured).toBe(true);
    expect(dto.deutschePostPasswordConfigured).toBe(true);

    const [row] = await db
      .select({
        stripeSecretKey: systemSettings.stripeSecretKey,
        stripeWebhookSecret: systemSettings.stripeWebhookSecret,
        smtpPass: systemSettings.smtpPass,
        deutschePostClientId: systemSettings.deutschePostClientId,
        deutschePostClientSecret: systemSettings.deutschePostClientSecret,
        deutschePostUsername: systemSettings.deutschePostUsername,
        deutschePostPassword: systemSettings.deutschePostPassword,
      })
      .from(systemSettings)
      .where(eq(systemSettings.id, "default"))
      .limit(1);
    expect(row).toBeDefined();
    expect(row?.stripeSecretKey).toMatch(/^enc:v1:/);
    expect(row?.stripeWebhookSecret).toMatch(/^enc:v1:/);
    expect(row?.smtpPass).toMatch(/^enc:v1:/);
    expect(decryptStoredSecret(row?.stripeSecretKey)).toBe(
      values.stripeSecretKey,
    );
    expect(decryptStoredSecret(row?.stripeWebhookSecret)).toBe(
      values.stripeWebhookSecret,
    );
    expect(decryptStoredSecret(row?.smtpPass)).toBe(values.smtpPass);
    for (const key of ["deutschePostClientId", "deutschePostClientSecret", "deutschePostUsername", "deutschePostPassword"] as const) {
      expect(row?.[key]).toMatch(/^enc:v1:/);
      expect(decryptStoredSecret(row?.[key])).toBe(values[key]);
    }
    expect((await request.patch("/api/admin/settings", { data: { deutschePostPassword: "x".repeat(23) } })).status()).toBe(422);
    const cleared = await request.patch("/api/admin/settings", { data: { deutschePostClientSecret: "" } });
    expect(cleared.status()).toBe(200);
    expect((await cleared.json()).deutschePostClientSecretConfigured).toBe(false);
    const authProbe = await request.post("/api/admin/settings/test-internetmarke");
    expect(await authProbe.json()).toEqual({ ok: false, reason: "not_configured" });
    expect(authProbe.headers()["cache-control"]).toContain("no-store");
    const formatProbe = await request.post("/api/admin/settings/internetmarke-formats");
    expect(await formatProbe.json()).toEqual({ ok: false, reason: "not_configured" });
    expect(formatProbe.headers()["cache-control"]).toContain("no-store");
    const previewProbe = await request.post("/api/admin/settings/internetmarke-preview", { data: { productCode: 123 } });
    expect(await previewProbe.json()).toEqual({ ok: false, reason: "not_configured" });
    expect(previewProbe.headers()["cache-control"]).toContain("no-store");
    expect((await request.post("/api/admin/settings/internetmarke-preview", { data: { productCode: 123, directCheckout: true } })).status()).toBe(422);
    const [after] = await db.select().from(systemSettings).where(eq(systemSettings.id, "default"));
    expect(after.deutschePostClientSecret).toBeNull();
    expect(decryptStoredSecret(after.deutschePostPassword)).toBe(values.deutschePostPassword);
  } finally {
    await db.delete(systemSettings).where(eq(systemSettings.id, "default"));
    invalidateSettingsCache();
  }
});

test("admin can save and remove Deutsche Post credentials without showing them again", async ({ page }) => {
  test.skip(!localDatabase || !process.env.ADMIN_PASSWORD || !process.env.POSTAI_SETTINGS_ENCRYPTION_KEY, "Requires isolated local test settings");
  try {
    expect((await page.request.post("/api/admin/login", { data: { password: process.env.ADMIN_PASSWORD } })).status()).toBe(200);
    await page.context().addCookies([{ name: "postai_locale", value: "de", url: baseURL }]);
    await page.goto("/admin#deutsche-post");
    await expect(page.getByRole("heading", { name: "Deutsche Post INTERNETMARKE / Products API" })).toBeVisible();
    await expect(page.getByText("Keine Bestellanbindung")).toBeVisible();
    await page.locator("#deutschePostClientId").fill("synthetic-ui-client");
    await page.locator("#deutschePostClientSecret").fill("synthetic-ui-secret");
    await page.locator("#deutschePostUsername").fill("synthetic-ui@example.invalid");
    await page.locator("#deutschePostPassword").fill("synthetic-ui-pass");
    await page.getByRole("button", { name: "Instellingen Opslaan in Database" }).click();
    await expect(page.locator("#deutschePostClientId")).toHaveValue("");
    await page.route("**/api/admin/settings/test-deutsche-post", (route) => route.fulfill({ json: { success: true, count: 123 } }));
    await page.getByRole("button", { name: "Products API testen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "123 Produkteinträge empfangen" })).toBeVisible();
    await page.unroute("**/api/admin/settings/test-deutsche-post");
    await page.route("**/api/admin/settings/test-deutsche-post", (route) => route.fulfill({ json: { success: false, reason: "access_denied" } }));
    await page.getByRole("button", { name: "Products API testen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Zugriff abgelehnt (401/403)" })).toBeVisible();
    await page.route("**/api/admin/settings/deutsche-post-products", (route) => route.fulfill({ json: { success: true, count: 1, truncated: false, retrievedAt: "2026-01-01T12:00:00Z", products: [{ code: "405", name: "Testbrief", transport: "national", grossPrice: 1.1, currency: "EUR", startDate: null, endDate: null, priceStartDate: null, priceEndDate: null, minWeight: 0, maxWeight: 20, mappingInvalidFields: ["priceThrough"] }] } }));
    await page.getByRole("button", { name: "Produktübersicht abrufen" }).click();
    await expect(page.getByText("Testbrief")).toBeVisible();
    await expect(page.getByText("1.1 EUR")).toBeVisible();
    await page.route("**/api/admin/settings/test-internetmarke", (route) => route.fulfill({ json: { ok: true } }));
    await page.getByRole("button", { name: "Portokasse-Anmeldung testen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Portokasse-Anmeldung erfolgreich" })).toBeVisible();
    await page.route("**/api/admin/settings/postage-diagnostics", (route) => route.fulfill({ json: { items: [{ id: "synthetic-job", orderId: "synthetic-order", state: "unknown", startedAt: "2026-01-01T00:00:00Z", cartRecordedAt: "2026-01-01T00:00:10Z", checkoutStartedAt: null, unknownAt: "2026-01-01T00:01:00Z" }], truncated: true } }));
    await page.getByRole("button", { name: "Protokoll anzeigen" }).click();
    await expect(page.getByText("Order: synthetic-order · Job: synthetic-job")).toBeVisible();
    await expect(page.getByText(/weitere vorhanden/)).toBeVisible();
    await page.route("**/api/admin/settings/postage-observation", (route) => route.fulfill({ json: { ok: true, voucherCount: 1 } }));
    await page.getByRole("button", { name: "DHL-Warenkorb nur lesen" }).click();
    await expect(page.getByText(/Passende Warenkorb-Antwort mit 1 Marken-ID/)).toBeVisible();
    await page.unroute("**/api/admin/settings/postage-observation");
    await page.route("**/api/admin/settings/postage-observation", (route) => route.fulfill({ status: 503, json: { ok: false, reason: "unavailable" } }));
    await page.getByRole("button", { name: "DHL-Warenkorb nur lesen" }).click();
    await expect(page.getByText("Abruf ergebnislos; nicht erneut kaufen.")).toBeVisible();
    await page.route("**/api/admin/settings/internetmarke-formats", (route) => route.fulfill({ json: { ok: true, count: 1, truncated: false, formats: [{ id: 12, name: "Testformat A4", pageType: "REGULARPAGE", addressPossible: true, widthMm: 210, heightMm: 297, orientation: "PORTRAIT", columns: 2, rows: 3 }] } }));
    await expect(page.getByRole("button", { name: "Druckformate abrufen" })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "DHL-Muster abrufen" })).toHaveCount(1);
    await page.getByRole("button", { name: "Druckformate abrufen" }).click();
    await expect(page.getByText("Testformat A4")).toBeVisible();
    await expect(page.getByText(/Seite in mm: 210 × 297/)).toBeVisible();
    await page.route("**/api/admin/settings/internetmarke-preview", (route) => route.fulfill({ json: { ok: true, imageBase64: "iVBORw0KGgo=" } }));
    await page.locator("#dp-preview-product").fill("123");
    await page.getByRole("button", { name: "DHL-Muster abrufen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "MUSTER — KEINE GÜLTIGE FRANKIERUNG" })).toBeVisible();
    await expect(page.getByRole("img", { name: "DHL-Muster ohne gültige Frankierung" })).toBeVisible();
    await expect(page.getByText(/priceThrough/)).toBeVisible();
    await page.route("**/api/admin/settings/deutsche-post-products/dry-run", (route) => route.fulfill({ json: { ok: false, reason: "missing_fields", invalidFields: ["priceThrough"], referenceDay: "2026-06-15" } }));
    for (const [field, value] of Object.entries({ externalId: "405", weightG: "20", lengthMm: "235", widthMm: "125", heightMm: "5" })) await page.locator(`#dp-dry-${field}`).fill(value);
    await page.getByRole("button", { name: "Produkt testweise prüfen" }).click();
    await expect(page.getByRole("status").filter({ hasText: "unvollständig oder widersprüchlich" })).toBeVisible();
    await expect(page.getByText("Nicht angegeben").first()).toBeVisible();
    await expect(page.locator("#deutschePostPassword")).toHaveValue("");
    await expect(page.getByRole("checkbox", { name: "API client ID / API key beim Speichern löschen" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("checkbox", { name: "API client ID / API key beim Speichern löschen" })).toBeVisible();
    await expect(page.locator("#deutschePostClientId")).toHaveValue("");
    await page.getByRole("checkbox", { name: "API client ID / API key beim Speichern löschen" }).check();
    await expect(page.locator("#deutschePostClientId")).toBeDisabled();
    await page.getByRole("button", { name: "Instellingen Opslaan in Database" }).click();
    await expect(page.getByRole("checkbox", { name: "API client ID / API key beim Speichern löschen" })).toHaveCount(0);
    const [stored] = await db.select().from(systemSettings).where(eq(systemSettings.id, "default"));
    expect(stored.deutschePostClientId).toBeNull();
    expect(decryptStoredSecret(stored.deutschePostPassword)).toBe("synthetic-ui-pass");
  } finally {
    await db.delete(systemSettings).where(eq(systemSettings.id, "default"));
    invalidateSettingsCache();
  }
});
