import { expect, test, request as playwrightRequest } from "@playwright/test";
import { jsPDF } from "jspdf";

function makePdf(blank = false, multiple = false) {
  const pdf = new jsPDF();
  if (!blank) pdf.text(["Absender: Anna Meyer", "Hauptstrasse 1", "10115 Berlin", "", "Empfaenger: Firma Test", "Beispielweg 2", "50667 Koeln", "", "Mein eigener Brieftext."], 20, 20);
  if (multiple) { pdf.addPage(); pdf.text("Tweede pagina", 20, 20); }
  return Buffer.from(pdf.output("arraybuffer"));
}

test("import endpoint requires authentication and rejects invalid PDF files", async ({ request }) => {
  const anonymous = await playwrightRequest.newContext();
  try {
    const noSession = await anonymous.post("http://localhost:3000/api/letter-import", { multipart: { file: { name: "brief.pdf", mimeType: "application/pdf", buffer: makePdf() } } });
    expect(noSession.status()).toBe(401);
  } finally { await anonymous.dispose(); }
  const login = await request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } });
  expect(login.status()).toBe(200);
  const { token } = await login.json();
  const headers = { "x-postai-session": token };
  const demoSave = await request.post("/api/letter-drafts", { headers, multipart: { file: { name: "brief.pdf", mimeType: "application/pdf", buffer: makePdf() } } });
  expect(demoSave.status()).toBe(403);
  const valid = await request.post("/api/letter-import", { headers, multipart: { file: { name: "brief.pdf", mimeType: "application/pdf", buffer: makePdf() } } });
  expect(valid.status()).toBe(200);
  expect(valid.headers()["cache-control"]).toContain("no-store");
  const inspected = await valid.json();
  expect(inspected.text).toContain("Mein eigener Brieftext.");
  expect(inspected.inspection.nonA4PortraitPages).toEqual([]);
  expect(inspected.inspection.pagesWithAnnotations).toEqual([]);
  const blank = await request.post("/api/letter-import", { headers, multipart: { file: { name: "blank.pdf", mimeType: "application/pdf", buffer: makePdf(true) } } });
  expect(blank.status()).toBe(422);
  expect((await blank.json()).error).toBe("no_text");
  const invalid = await request.post("/api/letter-import", { headers, multipart: { file: { name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not pdf") } } });
  expect(invalid.status()).toBe(422);
});

test("mobile visitor can inspect an own PDF without creating an order", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { randomUUID } = await import("node:crypto");
  const login = await page.request.post("/api/auth/register", { data: { name: "Mobile Draft", email: `mobile-${randomUUID()}@example.invalid`, password: randomUUID() } });
  expect(login.status()).toBe(201);
  await page.goto("/brief-upload");
  await expect(page.getByText(/Bestellen is hier nog niet mogelijk/)).toBeVisible();
  await expect(page.locator("#letter-pdf")).toBeEnabled();
  await page.locator("#letter-pdf").setInputFiles({ name: "eigen-brief.pdf", mimeType: "application/pdf", buffer: makePdf(false, true) });
  await expect(page.getByText("eigen-brief.pdf")).toBeVisible();
  const canvas = page.locator('canvas[aria-label="Originele PDF, pagina 1"]');
  await expect(canvas).toBeVisible();
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Volgende" })).toBeEnabled();
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Volgende" }).click();
  await expect(page.getByText("Pagina 2 / 2")).toBeVisible();
  await page.getByRole("button", { name: "Tekst controleren" }).click();
  await expect(page.getByRole("heading", { name: /Herkenning controleren/ })).toBeVisible();
  await expect(page.locator("#sender-hint")).toHaveValue(/Anna Meyer/);
  await page.getByText("Herkende tekst tonen").click();
  await expect(page.getByText(/Mein eigener Brieftext/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.getByRole("button", { name: /bestel|betalen/i }).count()).toBe(0);
  await page.locator("#sender-hint").fill("Anna Meyer\nHauptstrasse 1\n10115 Berlin");
  await page.locator("#recipient-hint").fill("Beispiel GmbH\nMusterweg 3\n50667 Köln");
  await page.getByRole("button", { name: "Als concept opslaan" }).click();
  await expect(page.getByText("Technische voorcontrole (geen drukakkoord)")).toBeVisible();
  await expect(page.getByText("Concept opgeslagen.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Ik heb alle pagina/ }).check();
  await page.getByRole("button", { name: "Controle opslaan" }).click();
  await expect(page.getByText("Origineel en adressen gecontroleerd; geen drukakkoord.")).toBeVisible();
  await page.reload();
  const draft = page.locator("li", { hasText: "eigen-brief.pdf" });
  await expect(draft).toBeVisible();
  await draft.getByRole("button", { name: "Openen", exact: true }).click();
  await expect(page.getByText("Origineel geopend. Controleer de tekst opnieuw om adressen te zien.")).toBeVisible();
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible();
  await page.getByRole("button", { name: "Tekst controleren" }).click();
  await expect(page.locator("#sender-hint")).toHaveValue("Anna Meyer\nHauptstrasse 1\n10115 Berlin");
  await expect(page.locator("#recipient-hint")).toHaveValue("Beispiel GmbH\nMusterweg 3\n50667 Köln");
  await page.locator("#recipient-hint").fill("Geprüft\nMusterweg 3\n50667 Köln");
  await page.getByRole("button", { name: "Wijzigingen opslaan" }).click();
  await expect(page.getByText("Concept opgeslagen.")).toBeVisible();
  await expect(page.getByText("Origineel en adressen gecontroleerd; geen drukakkoord.")).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await draft.getByRole("button", { name: "Verwijderen" }).click();
  await expect(draft).toHaveCount(0);
});

test("saved PDFs remain private, byte-identical, bounded and deletable", async ({ playwright }) => {
  const a = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
  const b = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
  const anonymous = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
  const { randomUUID } = await import("node:crypto");
  try {
    for (const client of [a, b]) {
      const registration = await client.post("/api/auth/register", { data: { name: "Draft User", email: `draft-${randomUUID()}@example.invalid`, password: randomUUID() } });
      expect(registration.status()).toBe(201);
    }
    const original = makePdf();
    const upload = () => ({ multipart: { file: { name: "test.pdf", mimeType: "application/pdf", buffer: original } } });
    expect((await anonymous.post("/api/letter-drafts", upload())).status()).toBe(401);
    const first = await a.post("/api/letter-drafts", upload());
    expect(first.status()).toBe(201);
    const draft = await first.json();
    expect(draft).not.toHaveProperty("pdfData");
    expect(draft).not.toHaveProperty("sha256");
    expect(draft.pageCount).toBe(1);
    const { createHash } = await import("node:crypto");
    const documentHash = createHash("sha256").update(original).digest("hex");
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: { revision: 1, sha256: documentHash, acknowledged: true } })).status()).toBe(409);
    expect((await b.get(`/api/letter-drafts/${draft.id}`)).status()).toBe(404);
    expect((await b.delete(`/api/letter-drafts/${draft.id}`)).status()).toBe(404);
    const addressEdit = { senderAddress: "Alice\nStrasse 1\n10115 Berlin", recipientAddress: "Firma\nWeg 2\n50667 Köln", revision: draft.revision };
    expect((await b.patch(`/api/letter-drafts/${draft.id}`, { data: addressEdit })).status()).toBe(404);
    const changes = await Promise.all([a.patch(`/api/letter-drafts/${draft.id}`, { data: addressEdit }), a.patch(`/api/letter-drafts/${draft.id}`, { data: addressEdit })]);
    expect(changes.map((response) => response.status()).sort()).toEqual([200, 409]);
    const invalid = await a.patch(`/api/letter-drafts/${draft.id}`, { data: { ...addressEdit, senderAddress: "bad\u0000name", revision: 2 } });
    expect(invalid.status()).toBe(422);
    const tooLarge = await a.patch(`/api/letter-drafts/${draft.id}`, { data: { ...addressEdit, senderAddress: "x".repeat(20_000), revision: 2 } });
    expect(tooLarge.status()).toBe(413);
    const stored = (await (await a.get("/api/letter-drafts")).json()).items.find((item: { id: string }) => item.id === draft.id);
    expect(stored.senderAddress).toBe(addressEdit.senderAddress);
    expect(stored.recipientAddress).toBe(addressEdit.recipientAddress);
    expect(stored.revision).toBe(2);
    const review = { revision: 2, sha256: documentHash, acknowledged: true };
    expect((await anonymous.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review })).status()).toBe(401);
    expect((await b.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review })).status()).toBe(404);
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: { ...review, acknowledged: false } })).status()).toBe(422);
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: { ...review, sha256: "a".repeat(64) } })).status()).toBe(409);
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: { ...review, revision: 1 } })).status()).toBe(409);
    const confirmed = await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review });
    expect(confirmed.status()).toBe(200);
    expect((await confirmed.json()).sourceReviewedRevision).toBe(2);
    const exportedResponse = await a.get("/api/privacy/export");
    expect(exportedResponse.headers()["cache-control"]).toContain("no-store");
    const exported = (await exportedResponse.json()).uploadedLetterDrafts;
    expect(exported).toHaveLength(1);
    expect(exported[0]).toMatchObject({ id: draft.id, senderAddress: addressEdit.senderAddress, recipientAddress: addressEdit.recipientAddress, revision: 2, sourceReviewedRevision: 2, sourceReviewedSha256: documentHash, sha256: documentHash });
    expect(Buffer.from(exported[0].pdfBase64, "base64")).toEqual(original);
    expect((await (await b.get("/api/privacy/export")).json()).uploadedLetterDrafts).toEqual([]);
    const edited = await a.patch(`/api/letter-drafts/${draft.id}`, { data: { ...addressEdit, recipientAddress: "Changed", revision: 2 } });
    expect(edited.status()).toBe(200);
    const afterEdit = (await (await a.get("/api/letter-drafts")).json()).items.find((item: { id: string }) => item.id === draft.id);
    expect(afterEdit.sourceReviewedAt).toBeNull();
    expect(afterEdit.sourceReviewedRevision).toBeNull();
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review })).status()).toBe(409);
    expect((await anonymous.get(`/api/letter-drafts/${draft.id}`)).status()).toBe(401);
    const response = await a.get(`/api/letter-drafts/${draft.id}`);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["content-disposition"]).toContain("attachment");
    expect(await response.body()).toEqual(original);
    expect((await (await b.get("/api/letter-drafts")).json()).items).toEqual([]);
    const rest = await Promise.all(Array.from({ length: 5 }, () => a.post("/api/letter-drafts", upload())));
    expect(rest.filter((res) => res.status() === 201)).toHaveLength(4);
    expect(rest.filter((res) => res.status() === 409)).toHaveLength(1);
    expect((await a.delete(`/api/letter-drafts/${draft.id}`)).status()).toBe(200);
    expect((await a.get(`/api/letter-drafts/${draft.id}`)).status()).toBe(404);
  } finally { await Promise.all([a.dispose(), b.dispose(), anonymous.dispose()]); }
});

test("account deletion removes uploaded originals from the database", async ({ request }) => {
  const { randomUUID } = await import("node:crypto");
  const { Client } = await import("pg");
  const registration = await request.post("/api/auth/register", { data: { name: "Delete Test", email: `delete-draft-${randomUUID()}@example.invalid`, password: randomUUID() } });
  expect(registration.status()).toBe(201);
  const uploaded = await request.post("/api/letter-drafts", { multipart: { file: { name: "delete.pdf", mimeType: "application/pdf", buffer: makePdf() } } });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    expect((await db.query("SELECT id FROM uploaded_letter_drafts WHERE id = $1", [id])).rowCount).toBe(1);
    expect((await request.post("/api/privacy/delete", { data: { confirm: "VERWIJDEREN" } })).status()).toBe(200);
    expect((await db.query("SELECT id FROM uploaded_letter_drafts WHERE id = $1", [id])).rowCount).toBe(0);
    expect((await request.get("/api/privacy/export")).status()).toBe(401);
  } finally { await db.end(); }
});
