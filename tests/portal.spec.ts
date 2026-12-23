import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { testDatabaseUrl } from "./global-setup";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const ADMIN_PASSWORD = "playwright-validation-only";

async function register(request: APIRequestContext, name = "Erika Muster") {
  const email = `portal-${randomUUID()}@example.test`;
  const response = await request.post("/api/auth/register", { data: { name, email, password: "Sicheres-Passwort-1234" } });
  expect(response.status()).toBe(201);
  return email;
}

const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function expectAccessible(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).include(".cbp").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), label).toEqual([]);
}

/** Waits until portal data has replaced the loading state. */
async function open(page: Page, path: string, heading: string | RegExp) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

async function createDraft(request: APIRequestContext, type = "frage") {
  const response = await request.post("/api/portal/applications", { data: { type } });
  expect(response.status()).toBe(201);
  return (await response.json()).id as string;
}

test("anonymous visitors get no data", async ({ page, request }) => {
  expect((await request.get("/api/portal/snapshot")).status()).toBe(401);
  expect((await request.get("/api/admin/portal")).status()).toBe(401);
  await page.goto("/portal/dokumente");
  await expect(page).toHaveURL(/\/login\?next=%2Fportal%2Fdokumente/);
});

test("empty states are explained, accessible and fit every screen size", async ({ page }) => {
  await register(page.request);
  const screens: [string, string | RegExp, RegExp | null][] = [
    ["/portal", /Guten Tag/, /noch keine Anfrage/],
    ["/portal/vorgaenge", "Meine Vorgänge", /Noch keine Vorgänge/],
    ["/portal/anfragen", "Meine Anfragen", /Noch keine Anfragen/],
    ["/portal/postfach", "Postfach", /Postfach ist leer/],
    ["/portal/dokumente", "Dokumente", /Noch keine Dokumente/],
    ["/portal/termine", "Termine und Fristen", /Noch keine Fristen/],
    ["/portal/anfragen/neu", "Neue Anfrage", null],
    ["/portal/informationen", "Datenschutz und Hilfe", null],
  ];
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, heading, empty] of screens) {
      await open(page, path, heading);
      if (empty) await expect(page.getByText(empty).first()).toBeVisible();
      expect(await horizontalOverflow(page), `${path} @${width}`).toBeLessThanOrEqual(0);
      await expect(page.getByRole("button", { name: "Braini fragen" }).last()).toBeInViewport();
      if (width !== 768) await expectAccessible(page, `${path} @${width}`);
    }
  }
});

test("complete journey: draft, errors, submit, staff question, resubmit, completion", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await register(page.request);
  await open(page, "/portal/anfragen/neu", "Neue Anfrage");
  await page.getByRole("button", { name: "Weiter zu den Angaben" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Art Ihrer Anfrage" })).toBeFocused();
  await page.getByRole("radio", { name: /Hilfe bei einem Schreiben/ }).check();
  await page.getByRole("button", { name: "Weiter zu den Angaben" }).click();
  await expect(page).toHaveURL(/\/portal\/anfragen\/[0-9a-f-]{36}$/);
  const url = page.url();

  // Missing information is listed and linked to the fields.
  await page.getByRole("button", { name: "Weiter zum Prüfen" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Bitte prüfen Sie Ihre Angaben" })).toBeFocused();
  await expect(page.getByLabel("Von wem ist das Schreiben?")).toHaveAttribute("aria-invalid", "true");
  await expectAccessible(page, "form with errors");

  await page.getByLabel("Von wem ist das Schreiben?").fill("Beispiel Versicherung AG");
  await page.getByLabel("Datum des Schreibens").fill("2026-12-10");
  await page.getByLabel("Was möchten Sie erreichen?").fill("Ich möchte sachlich antworten.");

  // A wrong file type is rejected by content.
  await page.getByLabel("Dokument hinzufügen").setInputFiles({ name: "brief.pdf", mimeType: "application/pdf", buffer: Buffer.from("kein PDF") });
  await page.getByRole("button", { name: "Hochladen" }).click();
  await expect(page.getByText("Dieses Dateiformat wird nicht unterstützt.").first()).toBeVisible();
  await page.getByLabel("Dokument hinzufügen").setInputFiles({ name: "schreiben.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByRole("button", { name: "Hochladen" }).click();
  await expect(page.getByText(/wurde gespeichert, aber noch nicht gesendet/)).toBeVisible();

  await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
  await expect(page.getByText("Gespeichert. Noch nicht gesendet.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Von wem ist das Schreiben?")).toHaveValue("Beispiel Versicherung AG");

  // Braini on a draft: no submission or approval claims.
  await page.getByRole("button", { name: "Braini fragen" }).click();
  const braini = page.getByRole("dialog", { name: "Braini" });
  await expect(braini.getByLabel("Ihre Frage an Braini")).toBeFocused();
  await braini.getByLabel("Ihre Frage an Braini").fill("Wurde mein Antrag genehmigt?");
  await braini.getByRole("button", { name: "Fragen", exact: true }).click();
  await expect(braini.getByText(/keine Genehmigung oder Bewilligung bestätigen/)).toBeVisible();
  await expect(braini.getByText("Bitte durch einen Menschen prüfen")).toBeVisible();
  await expect(braini.getByText(/Status: Entwurf – nicht gesendet/)).toBeVisible();
  await expectAccessible(page, "Braini panel");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Braini fragen" })).toBeFocused();

  // Review step, explicit confirmation, receipt.
  await page.getByRole("button", { name: "Weiter zum Prüfen" }).click();
  await expect(page.getByRole("heading", { name: "Bitte prüfen Sie Ihre Angaben" })).toBeVisible();
  await page.getByRole("button", { name: "Verbindlich an CollaBrains senden" }).click();
  await expect(page.getByText("Bitte bestätigen Sie").first()).toBeVisible();
  await page.getByLabel("Ich habe meine Angaben geprüft.").check();
  await expectAccessible(page, "review step");
  await page.getByRole("button", { name: "Verbindlich an CollaBrains senden" }).click();
  await expect(page.getByText("Eingangsbestätigung:")).toBeVisible();
  await expect(page.getByText("Mit Anfrage gesendet")).toBeVisible();
  await expect(page.getByRole("button", { name: "schreiben.pdf löschen" })).toHaveCount(0);

  // Staff works the queue in a separate browser context.
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  expect((await staff.request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } })).status()).toBe(200);
  await staff.goto("/admin/portal");
  const card = staff.locator("#queue").locator("..").locator("li").filter({ hasText: "Hilfe bei einem Schreiben" }).filter({ hasText: "Erika Muster" }).first();
  await card.getByRole("button", { name: "Bearbeitung beginnen" }).click();
  await expect(card.getByText("In Bearbeitung")).toBeVisible();
  await expect(card.getByRole("button", { name: "Rückfrage senden" })).toBeDisabled();
  await card.getByRole("textbox").fill("Bitte nennen Sie die Versicherungsnummer.");
  await card.getByRole("button", { name: "Rückfrage senden" }).click();
  await expect(card.getByText("Ihre Angaben fehlen")).toBeVisible();
  await expectAccessible(staff, "staff queue");

  await page.goto(url);
  await expect(page.getByText("Rückfrage von CollaBrains:")).toBeVisible();
  await page.getByLabel("Was möchten Sie erreichen?").fill("Versicherungsnummer 123. Ich möchte sachlich antworten.");
  await page.getByRole("button", { name: "Weiter zum Prüfen" }).click();
  await page.getByLabel("Ich habe meine Angaben geprüft.").check();
  await page.getByRole("button", { name: "Verbindlich an CollaBrains senden" }).click();
  await expect(page.getByText("Eingangsbestätigung:")).toBeVisible();
  // The first submitted version is still retrievable.
  await page.getByText("Gesendete Fassung anzeigen").first().click();
  await expect(page.locator("details").first().getByText("Ich möchte sachlich antworten.", { exact: true })).toBeVisible();

  await staff.reload();
  await card.getByRole("button", { name: "Bearbeitung beginnen" }).click();
  await card.getByRole("textbox").fill("Ihr Antwortentwurf liegt im Postfach.");
  await card.getByRole("button", { name: "Bearbeitung abschließen" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Das ist keine Entscheidung einer Behörde.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Anfrage zurückziehen" })).toHaveCount(0);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await expectAccessible(page, `completed application @${width}`);
  }
  await staffContext.close();
});

test("messages, handover, deadlines, appointments and mobile menu", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await register(page.request, "Max Beispiel");
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/portal", /Guten Tag, Max/);
  await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("link", { name: "Termine und Fristen" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Termine und Fristen" })).toBeVisible();

  await page.getByRole("button", { name: "Frist speichern" }).click();
  await expect(page.getByText("Bitte benennen Sie die Frist.").first()).toBeVisible();
  await page.locator("#deadline-title").fill("Antwort an Versicherung");
  await page.locator("#deadline-date").fill("2030-01-15");
  await page.getByRole("button", { name: "Frist speichern" }).click();
  await expect(page.getByText("Frist gespeichert.")).toBeVisible();

  await page.getByLabel("Thema").fill("Beratung zum Schreiben");
  await page.getByLabel("Wunschdatum").fill("2030-01-10");
  await page.getByRole("button", { name: "Termin anfragen" }).click();
  await expect(page.getByText("Er ist noch nicht bestätigt.")).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectAccessible(page, "dates with data @390");

  // Braini hands a question to a person only after the customer confirms.
  await page.getByRole("button", { name: "Braini fragen" }).click();
  const braini = page.getByRole("dialog", { name: "Braini" });
  await braini.getByLabel("Ihre Frage an Braini").fill("Ich möchte mit einem Mitarbeiter sprechen");
  await braini.getByRole("button", { name: "Fragen", exact: true }).click();
  await braini.getByRole("button", { name: "An eine Person weitergeben" }).click();
  expect((await (await page.request.get("/api/portal/snapshot")).json()).messages).toHaveLength(0);
  await braini.getByRole("button", { name: "Nachricht senden" }).click();
  await expect(braini.getByText("Nachricht gesendet")).toBeVisible();
  await braini.getByRole("button", { name: "Braini schließen" }).click();

  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
  await staff.goto("/admin/portal");
  const thread = staff.locator("li").filter({ hasText: "Max Beispiel" }).filter({ hasText: "Frage aus dem Braini-Gespräch" }).first();
  await thread.getByLabel("Antwort").fill("Gern, wir rufen Sie an.");
  await thread.getByRole("button", { name: "Antwort senden" }).click();
  await expect(thread).toHaveCount(0);
  const request = staff.locator("li").filter({ hasText: "Beratung zum Schreiben" }).first();
  await request.getByLabel(/Bestätigter Zeitpunkt/).fill("2030-01-10T10:00");
  await request.getByRole("button", { name: "Termin bestätigen" }).click();
  await expect(request).toHaveCount(0);
  await staffContext.close();

  await open(page, "/portal/postfach", "Postfach");
  await expect(page.getByText("Gern, wir rufen Sie an.")).toBeVisible();
  await page.getByRole("button", { name: "Als gelesen markieren" }).click();
  await expect(page.getByText("Ungelesen")).toHaveCount(0);
  await expectAccessible(page, "inbox with data @390");
  await open(page, "/portal/termine", "Termine und Fristen");
  await expect(page.getByText("Bestätigt", { exact: true })).toBeVisible();
});

test("load failures and expired sessions are shown honestly", async ({ page }) => {
  await register(page.request);
  let fail = true;
  await page.route("**/api/portal/snapshot", (route) => (fail ? route.fulfill({ status: 500, json: { error: "generic" } }) : route.continue()));
  await page.goto("/portal/anfragen");
  await expect(page.getByRole("alert").filter({ hasText: "Das hat nicht funktioniert" })).toBeVisible();
  await expect(page.getByText("Noch keine Anfragen")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Erneut laden" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Meine Anfragen" })).toBeVisible();
  await page.goto("/portal/anfragen/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Anfrage nicht gefunden" })).toBeVisible();
  await page.context().clearCookies();
  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("API: ownership, state rules, immutable history, export and erasure", async ({ page, playwright, baseURL }) => {
  await register(page.request);
  const owner = page.request;
  const id = await createDraft(owner);
  const snapshot = async () => (await owner.get("/api/portal/snapshot")).json();
  const caseId = (await snapshot()).applications[0].caseId;

  expect((await owner.post(`/api/portal/applications/${id}/submit`, { data: { confirm: true, revision: 1 } })).status()).toBe(422);
  expect((await owner.post(`/api/portal/applications/${id}/submit`, { data: { revision: 1 } })).status()).toBe(422);
  const saved = await owner.patch(`/api/portal/applications/${id}`, { data: { revision: 1, data: { betreff: "Frage", frage: "Wie geht es weiter?", status: "completed" } } });
  expect(await saved.json()).toEqual({ revision: 2 });
  expect((await owner.patch(`/api/portal/applications/${id}`, { data: { revision: 1, data: {} } })).status()).toBe(409);

  const upload = await owner.post("/api/portal/documents", { multipart: { applicationId: id, file: { name: "a.pdf", mimeType: "application/pdf", buffer: PDF } } });
  expect(upload.status()).toBe(201);
  const documentId = (await upload.json()).id;

  // Another account cannot see or touch anything.
  const other = await playwright.request.newContext({ baseURL });
  await register(other, "Andere Person");
  expect((await (await other.get("/api/portal/snapshot")).json()).applications).toHaveLength(0);
  for (const response of [
    await other.patch(`/api/portal/applications/${id}`, { data: { revision: 2, data: {} } }),
    await other.delete(`/api/portal/applications/${id}`),
    await other.post(`/api/portal/applications/${id}/submit`, { data: { confirm: true, revision: 2 } }),
    await other.post(`/api/portal/applications/${id}/withdraw`),
    await other.get(`/api/portal/documents/${documentId}`),
    await other.delete(`/api/portal/documents/${documentId}`),
    await other.patch(`/api/portal/cases/${caseId}`, { data: { status: "closed" } }),
    await other.post("/api/portal/applications", { data: { type: "frage", caseId } }),
    await other.post("/api/portal/messages", { data: { caseId, subject: "Fremd", body: "Fremder Zugriff" } }),
    await other.post("/api/portal/documents", { multipart: { caseId, file: { name: "a.pdf", mimeType: "application/pdf", buffer: PDF } } }),
  ]) expect(response.status(), response.url()).toBe(404);
  await other.dispose();

  // Staff never gets drafts or unsent documents.
  const staff = await playwright.request.newContext({ baseURL });
  await staff.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
  expect(JSON.stringify(await (await staff.get("/api/admin/portal")).json())).not.toContain(id);
  expect((await staff.get(`/api/admin/portal/documents/${documentId}`)).status()).toBe(404);
  expect((await staff.post("/api/admin/portal", { data: { action: "transition", applicationId: id, to: "in_review" } })).status()).toBe(409);

  expect((await owner.post(`/api/portal/applications/${id}/submit`, { headers: { "Sec-Fetch-Site": "cross-site" }, data: { confirm: true, revision: 2 } })).status()).toBe(403);
  const results = await Promise.all([1, 2, 3].map(() => owner.post(`/api/portal/applications/${id}/submit`, { data: { confirm: true, revision: 2 } })));
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409, 409]);
  const after = await snapshot();
  expect(after.events.filter((e: { toStatus: string }) => e.toStatus === "submitted")).toHaveLength(1);
  expect((await owner.delete(`/api/portal/applications/${id}`)).status()).toBe(409);
  expect((await owner.delete(`/api/portal/documents/${documentId}`)).status()).toBe(409);
  expect((await owner.patch(`/api/portal/cases/${caseId}`, { data: { status: "closed" } })).status()).toBe(409);
  const download = await owner.get(`/api/portal/documents/${documentId}`);
  expect(await download.body()).toEqual(PDF);
  expect(download.headers()["content-disposition"]).toContain("attachment");
  expect((await staff.get(`/api/admin/portal/documents/${documentId}`)).status()).toBe(200);
  await staff.dispose();

  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    await expect(pool.query("UPDATE portal_events SET note = 'x' WHERE application_id = $1", [id])).rejects.toThrow(/append-only/);
    const stored = await pool.query("SELECT data FROM portal_documents WHERE id = $1", [documentId]);
    expect(stored.rows[0].data.toString("utf8").startsWith("enc:v1:")).toBe(true);

    const exported = await (await owner.get("/api/privacy/export")).json();
    expect(exported.portal.applications[0].id).toBe(id);
    expect(exported.portal.documents[0].contentBase64).toBe(PDF.toString("base64"));
    expect((await owner.post("/api/privacy/delete", { data: { confirm: "LÖSCHEN" } })).status()).toBe(200);
    for (const table of ["portal_applications", "portal_events", "portal_documents"]) {
      const column = table === "portal_events" ? "application_id" : table === "portal_documents" ? "application_id" : "id";
      expect((await pool.query(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [id])).rowCount, table).toBe(0);
    }
  } finally {
    await pool.end();
  }
});
