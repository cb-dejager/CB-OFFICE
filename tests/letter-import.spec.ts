import { randomUUID } from "node:crypto";
import { expect, test, request as playwrightRequest } from "@playwright/test";
import { jsPDF } from "jspdf";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

function makePdf(blank = false, multiple = false) {
  const pdf = new jsPDF();
  if (!blank) pdf.text(["Absender: Anna Meyer", "Hauptstrasse 1", "10115 Berlin", "", "Empfaenger: Firma Test", "Beispielweg 2", "50667 Koeln", "", "Mein eigener Brieftext."], 20, 20);
  if (multiple) { pdf.addPage(); pdf.text("Tweede pagina", 20, 20); }
  return Buffer.from(pdf.output("arraybuffer"));
}

test("import endpoint requires authentication and rejects invalid PDF files", async ({ request }) => {
  const anonymous = await playwrightRequest.newContext({ baseURL });
  try {
    const noSession = await anonymous.post("/api/letter-import", { multipart: { file: { name: "brief.pdf", mimeType: "application/pdf", buffer: makePdf() } } });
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
  test.setTimeout(240_000);
  const missingFonts: string[] = [];
  page.on("console", (message) => { if (/Cannot load system font|Unable to load font|failed to fetch.*font/i.test(message.text())) missingFonts.push(message.text()); });
  await page.setViewportSize({ width: 375, height: 812 });
  const { randomUUID } = await import("node:crypto");
  const login = await page.request.post("/api/auth/register", { data: { name: "Mobile Draft", email: `mobile-${randomUUID()}@example.invalid`, password: randomUUID() } });
  expect(login.status()).toBe(201);
  await page.goto("/brief-upload");
  const journey = page.getByRole("list", { name: "Stappen" });
  await expect(journey.getByRole("listitem").nth(0)).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#letter-pdf")).toBeEnabled();
  const mobilePdf = makePdf(false, true);
  const fontResponse = page.waitForResponse((response) => response.url().includes("/api/pdf-standard-fonts/LiberationSans-Regular.ttf"));
  const chooserEvent = page.waitForEvent("filechooser");
  await page.getByText("Kies een PDF", { exact: true }).click();
  await (await chooserEvent).setFiles({ name: "eigen-brief.pdf", mimeType: "application/pdf", buffer: mobilePdf });
  // The order continuation section only appears once a file is chosen.
  await expect(page.getByRole("heading", { name: "Wil je deze PDF per post laten versturen?" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/bevestigt zelf elke pagina, adressen en prijs voordat je betaalt/)).toBeVisible();
  expect((await fontResponse).status()).toBe(200);
  await expect(page.locator("form").getByText("eigen-brief.pdf")).toBeVisible();
  await expect(journey.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
  const canvas = page.locator('canvas[aria-label="Originele PDF, pagina 1"]');
  await expect(canvas).toBeVisible();
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Volgende" })).toBeEnabled();
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Volgende" }).click();
  await expect(page.getByText("Pagina 2 / 2")).toBeVisible();
  await page.getByRole("button", { name: "PDF lezen en gegevens tonen" }).click();
  await expect(journey.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("heading", { name: /Stap 2: Controleer de gevonden gegevens/ })).toBeVisible();
  await expect(page.locator("#sender-hint")).toHaveValue(/Anna Meyer/);
  await page.getByText("Herkende tekst tonen").click();
  await expect(page.getByText(/Mein eigener Brieftext/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Verder met deze PDF bestellen" })).toBeEnabled();
  expect(await page.getByRole("button", { name: /betalen/i }).count()).toBe(0);
  await page.locator("#sender-hint").fill("Anna Meyer\nHauptstrasse 1\n10115 Berlin");
  await page.locator("#recipient-hint").fill("Beispiel GmbH\nMusterweg 3\n50667 Köln");
  await page.getByRole("button", { name: "Adresblad bekijken" }).click();
  await expect(page.locator('canvas[aria-label="Adresblad, pagina 1"]')).toBeVisible();
  const addressDownloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Alleen het adresblad downloaden" }).click();
  const addressDownload = await addressDownloadPromise;
  const { readFile } = await import("node:fs/promises");
  const { extractPdfText } = await import("../src/lib/postal/pdf-text");
  const addressPdf = await extractPdfText(await readFile(await addressDownload.path()));
  expect(addressPdf.text).toContain("Beispiel GmbH");
  expect(addressPdf.text).not.toContain("Mein eigener Brieftext");
  const combined = page.getByRole("region", { name: "Samengesteld voorbeeld" });
  await combined.getByRole("button", { name: "Voorbeeld maken" }).click();
  await expect(combined.locator('canvas[aria-label="Samengesteld voorbeeld, pagina 1"]')).toBeVisible();
  await expect(combined.getByText("Pagina 1 / 3")).toBeVisible();
  await combined.getByRole("button", { name: "Volgende" }).click();
  await expect(combined.getByText("Pagina 2 / 3")).toBeVisible();
  const combinedDownloadPromise = page.waitForEvent("download");
  await combined.getByRole("link", { name: "Voorbeeld downloaden" }).click();
  const combinedDownload = await combinedDownloadPromise;
  const combinedPdf = await extractPdfText(await readFile(await combinedDownload.path()));
  expect(combinedPdf.pages).toBe(3);
  expect(combinedPdf.text).toContain("Beispiel GmbH");
  expect(combinedPdf.text).toContain("Mein eigener Brieftext");
  expect(combinedPdf.text).toContain("Tweede pagina");
  await page.locator("#recipient-hint").fill("名字");
  await expect(page.locator('canvas[aria-label="Adresblad, pagina 1"]')).toHaveCount(0);
  await expect(combined.locator('canvas[aria-label^="Samengesteld voorbeeld"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Adresblad bekijken" }).click();
  await expect(page.getByText(/Dit adresblad ondersteunt momenteel alleen Latijnse tekens/)).toBeVisible();
  await page.locator("#recipient-hint").fill("Beispiel GmbH\nMusterweg 3\n50667 Köln");

  await page.getByRole("button", { name: "Als concept opslaan" }).click();
  await expect(page.getByText("Technische voorcontrole (geen drukakkoord)")).toBeVisible();
  await expect(page.getByText("Concept opgeslagen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Controleversie opslaan" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Ik heb alle pagina/ }).check();
  await page.getByRole("button", { name: "Controle opslaan" }).click();
  await expect(page.getByText("Origineel en adressen gecontroleerd; geen drukakkoord.")).toBeVisible();
  await page.getByRole("button", { name: "Controleversie opslaan" }).click();
  await expect(page.getByText("Controleversie opgeslagen.")).toBeVisible();
  const storedPreview = page.getByRole("region", { name: "Opgeslagen proefvoorbeeld" });
  await storedPreview.getByRole("button", { name: "Proefvoorbeeld bewaren" }).click();
  await expect(storedPreview.locator('canvas[aria-label="Samengesteld voorbeeld, pagina 1"]')).toBeVisible({ timeout: 60_000 });
  await expect(storedPreview.getByText("Pagina 1 / 3")).toBeVisible();
  const previewCheckbox = storedPreview.getByRole("checkbox", { name: /Ik heb alle pagina’s van dit voorlopige voorbeeld/ });
  await expect(previewCheckbox).toBeDisabled();
  await storedPreview.getByRole("button", { name: "Volgende" }).click();
  await expect(storedPreview.getByText("Pagina 2 / 3")).toBeVisible();
  await storedPreview.getByRole("button", { name: "Volgende" }).click();
  await expect(storedPreview.getByText("Pagina 3 / 3")).toBeVisible();
  await expect(previewCheckbox).toBeEnabled();
  await previewCheckbox.check();
  await storedPreview.getByRole("button", { name: "Voorlopige controle opslaan" }).click();
  await expect(storedPreview.getByText("Je controle van dit voorlopige voorbeeld is opgeslagen. Geen drukakkoord en geen bestelling.")).toBeVisible();
  const savedPdfDownload = page.waitForEvent("download");
  await storedPreview.getByRole("link", { name: "Bewaard voorbeeld downloaden" }).click();
  expect(missingFonts).toEqual([]);
  const savedPdfBytes = await readFile(await (await savedPdfDownload).path());
  const drafts = (await (await page.request.get("/api/letter-drafts")).json()).items;
  const currentDraft = drafts.find((item: { filename: string }) => item.filename === "eigen-brief.pdf");
  const serverPdfBytes = await (await page.request.get(`/api/letter-drafts/${currentDraft.id}/print-preview/pdf`)).body();
  expect(savedPdfBytes).toEqual(serverPdfBytes);
  await expect(page.getByText("Adresversie 1 · huidig opgeslagen")).toBeVisible();
  await page.getByText("Opgeslagen adressen tonen").click();
  await expect(page.getByText("Beispiel GmbH", { exact: false }).last()).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Origineel van deze versie downloaden" }).click();
  const downloaded = await downloadPromise;
  expect(await readFile(await downloaded.path())).toEqual(mobilePdf);
  await page.reload();
  const draft = page.locator("li", { hasText: "eigen-brief.pdf" });
  await expect(draft).toBeVisible();
  await draft.getByRole("button", { name: "Openen", exact: true }).click();
  await expect(page.getByText("Origineel geopend. Controleer de tekst opnieuw om adressen te zien.")).toBeVisible();
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible();
  await page.getByRole("button", { name: "PDF lezen en gegevens tonen" }).click();
  await expect(page.locator("#sender-hint")).toHaveValue("Anna Meyer\nHauptstrasse 1\n10115 Berlin");
  await expect(page.locator("#recipient-hint")).toHaveValue("Beispiel GmbH\nMusterweg 3\n50667 Köln");
  await expect(page.getByText("Adresversie 1 · huidig opgeslagen")).toBeVisible();
  const reopenedPreview = page.getByRole("region", { name: "Opgeslagen proefvoorbeeld" });
  await reopenedPreview.getByRole("button", { name: "Bewaard voorbeeld openen" }).click();
  await expect(reopenedPreview.locator('canvas[aria-label="Samengesteld voorbeeld, pagina 1"]')).toBeVisible({ timeout: 60_000 });
  await expect(reopenedPreview.getByText("Je controle van dit voorlopige voorbeeld is opgeslagen. Geen drukakkoord en geen bestelling.")).toBeVisible();
  await page.locator("#recipient-hint").fill("Geprüft\nMusterweg 3\n50667 Köln");
  await expect(page.getByRole("button", { name: "Controleversie opslaan" })).toBeDisabled();
  await expect(reopenedPreview.locator('canvas[aria-label^="Samengesteld voorbeeld"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Wijzigingen opslaan" }).click();
  await expect(page.getByText("Concept opgeslagen.")).toBeVisible();
  await expect(page.getByText("Origineel en adressen gecontroleerd; geen drukakkoord.")).toHaveCount(0);
  await expect(page.getByText("Adresversie 1", { exact: true })).toBeVisible();
  await page.getByText("Opgeslagen adressen tonen").click();
  await expect(page.getByText("Beispiel GmbH", { exact: false }).last()).toBeVisible();
  await draft.getByRole("button", { name: "Verwijderen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verwijderen" }).click();
  await expect(draft).toHaveCount(0);
});

test("saved PDFs remain private, byte-identical, bounded and deletable", async ({ playwright }) => {
  const a = await playwright.request.newContext({ baseURL });
  const b = await playwright.request.newContext({ baseURL });
  const anonymous = await playwright.request.newContext({ baseURL });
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
    const snapshotInput = { revision: 2, sha256: documentHash };
    const snapshotsUrl = `/api/letter-drafts/${draft.id}/snapshots`;
    expect((await anonymous.post(snapshotsUrl, { data: snapshotInput })).status()).toBe(401);
    expect((await b.post(snapshotsUrl, { data: snapshotInput })).status()).toBe(404);
    expect((await a.post(snapshotsUrl, { data: snapshotInput })).status()).toBe(409);
    const confirmed = await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review });
    expect(confirmed.status()).toBe(200);
    expect((await confirmed.json()).sourceReviewedRevision).toBe(2);
    const snapshots = await Promise.all([a.post(snapshotsUrl, { data: snapshotInput }), a.post(snapshotsUrl, { data: snapshotInput })]);
    expect(snapshots.map((response) => response.status()).sort()).toEqual([200, 201]);
    const [snapshot, sameSnapshot] = await Promise.all(snapshots.map((response) => response.json()));
    expect(sameSnapshot.id).toBe(snapshot.id);
    expect(snapshot).toMatchObject({ revision: 2, sourceSha256: documentHash, senderAddress: addressEdit.senderAddress, recipientAddress: addressEdit.recipientAddress });
    expect((await b.get(snapshotsUrl)).status()).toBe(404);
    expect((await b.get(`${snapshotsUrl}/${snapshot.id}`)).status()).toBe(404);
    expect((await anonymous.get(`${snapshotsUrl}/${snapshot.id}`)).status()).toBe(401);
    const snapshotPdf = await a.get(`${snapshotsUrl}/${snapshot.id}`);
    expect(snapshotPdf.headers()["cache-control"]).toContain("no-store");
    expect(await snapshotPdf.body()).toEqual(original);
    expect((await (await a.get(snapshotsUrl)).json()).items).toHaveLength(1);
    const previewUrl = `/api/letter-drafts/${draft.id}/print-preview`;
    const previewInput = { snapshotId: snapshot.id, revision: 2, sourceSha256: documentHash };
    expect((await anonymous.post(previewUrl, { data: previewInput })).status()).toBe(401);
    expect((await b.post(previewUrl, { data: previewInput })).status()).toBe(404);
    expect((await a.post(previewUrl, { data: { ...previewInput, revision: 1 } })).status()).toBe(409);
    const previews = await Promise.all([a.post(previewUrl, { data: previewInput }), a.post(previewUrl, { data: previewInput })]);
    expect(previews.map((response) => response.status()).sort()).toEqual([200, 201]);
    const [preview, samePreview] = await Promise.all(previews.map((response) => response.json()));
    expect(preview.id).toBe(samePreview.id);
    expect(preview.pageCount).toBe(2);
    expect((await b.get(previewUrl)).status()).toBe(404);
    expect((await b.get(`${previewUrl}/pdf`)).status()).toBe(404);
    expect((await anonymous.get(`${previewUrl}/pdf`)).status()).toBe(401);
    const savedPreview = await a.get(`${previewUrl}/pdf`);
    expect(savedPreview.headers()["cache-control"]).toContain("no-store");
    const previewBytes = await savedPreview.body();
    expect(createHash("sha256").update(previewBytes).digest("hex")).toBe(preview.sha256);
    expect((await (await a.get(previewUrl)).json()).sha256).toBe(preview.sha256);
    const reviewUrl = `${previewUrl}/review`;
    const previewReview = { previewId: preview.id, snapshotId: snapshot.id, revision: 2, sha256: preview.sha256, acknowledged: true };
    expect(preview.reviewAcknowledgedAt).toBeNull();
    expect((await anonymous.post(reviewUrl, { data: previewReview })).status()).toBe(401);
    expect((await b.post(reviewUrl, { data: previewReview })).status()).toBe(404);
    expect((await a.post(reviewUrl, { data: { ...previewReview, acknowledged: false } })).status()).toBe(422);
    expect((await a.post(reviewUrl, { data: { ...previewReview, revision: 1 } })).status()).toBe(409);
    expect((await a.post(reviewUrl, { data: { ...previewReview, snapshotId: "00000000-0000-4000-8000-000000000000" } })).status()).toBe(409);
    expect((await a.post(reviewUrl, { data: { ...previewReview, previewId: "00000000-0000-4000-8000-000000000000" } })).status()).toBe(409);
    expect((await a.post(reviewUrl, { data: { ...previewReview, sha256: "f".repeat(64) } })).status()).toBe(409);
    const { Client } = await import("pg");
    const testDb = new Client({ connectionString: process.env.DATABASE_URL });
    await testDb.connect();
    try {
      // The tables hold authenticated encrypted envelopes, not plaintext PDFs.
      // Preserve the ciphertext so the corruption checks can restore valid rows.
      const storedPreview = await testDb.query("SELECT pdf_data FROM uploaded_letter_previews WHERE id = $1", [preview.id]);
      const storedDraft = await testDb.query("SELECT pdf_data FROM uploaded_letter_drafts WHERE id = $1", [draft.id]);
      const previewCiphertext = Buffer.from(storedPreview.rows[0].pdf_data);
      const draftCiphertext = Buffer.from(storedDraft.rows[0].pdf_data);
      expect(previewCiphertext.toString("utf8")).toMatch(/^enc:v1:/);
      expect(draftCiphertext.toString("utf8")).toMatch(/^enc:v1:/);
      await testDb.query("UPDATE uploaded_letter_previews SET pdf_data = $1 WHERE id = $2", [Buffer.from("damaged"), preview.id]);
      expect((await a.get(`${previewUrl}/pdf`)).status()).toBe(409);
      expect((await a.post(reviewUrl, { data: previewReview })).status()).toBe(409);
      await testDb.query("UPDATE uploaded_letter_previews SET pdf_data = $1 WHERE id = $2", [previewCiphertext, preview.id]);
      await testDb.query("UPDATE uploaded_letter_drafts SET pdf_data = $1 WHERE id = $2", [Buffer.from("damaged"), draft.id]);
      expect((await a.post(reviewUrl, { data: previewReview })).status()).toBe(409);
      await testDb.query("UPDATE uploaded_letter_drafts SET pdf_data = $1 WHERE id = $2", [draftCiphertext, draft.id]);
    } finally { await testDb.end(); }
    const reviewResults = await Promise.all([a.post(reviewUrl, { data: previewReview }), a.post(reviewUrl, { data: previewReview })]);
    expect(reviewResults.map((response) => response.status())).toEqual([200, 200]);
    expect(reviewResults[0].headers()["cache-control"]).toContain("no-store");
    const acknowledgements = await Promise.all(reviewResults.map((response) => response.json()));
    expect(acknowledgements[0].acknowledgedAt).toBeTruthy();
    expect(acknowledgements[1].acknowledgedAt).toBe(acknowledgements[0].acknowledgedAt);
    expect((await (await a.get(previewUrl)).json()).reviewAcknowledgedAt).toBe(acknowledgements[0].acknowledgedAt);
    const { extractPdfText } = await import("../src/lib/postal/pdf-text");
    const extractedPreview = await extractPdfText(previewBytes);
    expect(extractedPreview.pages).toBe(2);
    expect(extractedPreview.text).toContain("Mein eigener Brieftext");

    const exportedResponse = await a.get("/api/privacy/export");
    expect(exportedResponse.headers()["cache-control"]).toContain("no-store");
    const exported = (await exportedResponse.json()).uploadedLetterDrafts;
    expect(exported).toHaveLength(1);
    expect(exported[0]).toMatchObject({ id: draft.id, senderAddress: addressEdit.senderAddress, recipientAddress: addressEdit.recipientAddress, revision: 2, sourceReviewedRevision: 2, sourceReviewedSha256: documentHash, sha256: documentHash });
    expect(Buffer.from(exported[0].pdfBase64, "base64")).toEqual(original);
    const fullExport = await (await a.get("/api/privacy/export")).json();
    expect(fullExport.uploadedLetterSnapshots).toHaveLength(1);
    expect(fullExport.uploadedLetterSnapshots[0].id).toBe(snapshot.id);
    expect(fullExport.uploadedLetterPreviews).toHaveLength(1);
    expect(fullExport.uploadedLetterPreviews[0].reviewAcknowledgedAt).toBe(acknowledgements[0].acknowledgedAt);
    expect(Buffer.from(fullExport.uploadedLetterPreviews[0].pdfBase64, "base64")).toEqual(previewBytes);
    expect((await (await b.get("/api/privacy/export")).json()).uploadedLetterPreviews).toEqual([]);
    expect((await (await b.get("/api/privacy/export")).json()).uploadedLetterSnapshots).toEqual([]);
    expect((await (await b.get("/api/privacy/export")).json()).uploadedLetterDrafts).toEqual([]);
    const [edited, racedReview] = await Promise.all([a.patch(`/api/letter-drafts/${draft.id}`, { data: { ...addressEdit, recipientAddress: "Changed", revision: 2 } }), a.post(reviewUrl, { data: previewReview })]);
    expect(edited.status()).toBe(200);
    expect([200, 409]).toContain(racedReview.status());
    expect((await a.post(reviewUrl, { data: previewReview })).status()).toBe(409);
    const afterEdit = (await (await a.get("/api/letter-drafts")).json()).items.find((item: { id: string }) => item.id === draft.id);
    expect(afterEdit.sourceReviewedAt).toBeNull();
    expect(afterEdit.sourceReviewedRevision).toBeNull();
    expect((await a.get(previewUrl)).status()).toBe(404);
    expect((await a.get(`${previewUrl}/pdf`)).status()).toBe(404);
    expect((await (await a.get("/api/privacy/export")).json()).uploadedLetterPreviews).toEqual([]);
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: review })).status()).toBe(409);
    expect((await a.post(snapshotsUrl, { data: snapshotInput })).status()).toBe(409);
    expect((await (await a.get(snapshotsUrl)).json()).items[0].recipientAddress).toBe(addressEdit.recipientAddress);
    expect(await (await a.get(`${snapshotsUrl}/${snapshot.id}`)).body()).toEqual(original);
    expect((await a.post(`/api/letter-drafts/${draft.id}/source-review`, { data: { ...review, revision: 3 } })).status()).toBe(200);
    const [racingSnapshot, racingEdit] = await Promise.all([
      a.post(snapshotsUrl, { data: { revision: 3, sha256: documentHash } }),
      a.patch(`/api/letter-drafts/${draft.id}`, { data: { ...addressEdit, recipientAddress: "Another recipient", revision: 3 } }),
    ]);
    expect(racingEdit.status()).toBe(200);
    expect([201, 409]).toContain(racingSnapshot.status());
    if (racingSnapshot.status() === 201) expect((await racingSnapshot.json()).recipientAddress).toBe("Changed");
    expect((await anonymous.get(`/api/letter-drafts/${draft.id}`)).status()).toBe(401);
    const response = await a.get(`/api/letter-drafts/${draft.id}`);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["content-disposition"]).toContain("attachment");
    expect(await response.body()).toEqual(original);
    expect((await (await b.get("/api/letter-drafts")).json()).items).toEqual([]);
    // The in-memory PGlite wire server used by Playwright reports PostgreSQL
    // portal errors when five uploads hit the app's connection pool at once.
    // Pairs still exercise the per-owner lock while keeping the harness stable.
    const firstBatch = await Promise.all([a.post("/api/letter-drafts", upload()), a.post("/api/letter-drafts", upload())]);
    const secondBatch = await Promise.all([a.post("/api/letter-drafts", upload()), a.post("/api/letter-drafts", upload())]);
    const finalUpload = await a.post("/api/letter-drafts", upload());
    const rest = [...firstBatch, ...secondBatch, finalUpload];
    expect(rest.filter((res) => res.status() === 201)).toHaveLength(4);
    expect(rest.filter((res) => res.status() === 409)).toHaveLength(1);
    expect((await a.delete(`/api/letter-drafts/${draft.id}`)).status()).toBe(200);
    expect((await a.get(`${snapshotsUrl}/${snapshot.id}`)).status()).toBe(404);
    expect((await a.get(`/api/letter-drafts/${draft.id}`)).status()).toBe(404);
  } finally { await Promise.all([a.dispose(), b.dispose(), anonymous.dispose()]); }
});

test("account deletion removes uploaded originals from the database", async ({ request }) => {
  const { randomUUID } = await import("node:crypto");
  const { Client } = await import("pg");
  const registration = await request.post("/api/auth/register", { data: { name: "Delete Test", email: `delete-draft-${randomUUID()}@example.invalid`, password: randomUUID() } });
  expect(registration.status()).toBe(201);
  const original = makePdf();
  const uploaded = await request.post("/api/letter-drafts", { multipart: { file: { name: "delete.pdf", mimeType: "application/pdf", buffer: original }, senderAddress: "Sender", recipientAddress: "Recipient" } });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  const { createHash } = await import("node:crypto");
  const sha256 = createHash("sha256").update(original).digest("hex");
  expect((await request.post(`/api/letter-drafts/${id}/source-review`, { data: { revision: 1, sha256, acknowledged: true } })).status()).toBe(200);
  const snapshotResponse = await request.post(`/api/letter-drafts/${id}/snapshots`, { data: { revision: 1, sha256 } });
  expect(snapshotResponse.status()).toBe(201);
  const snapshot = await snapshotResponse.json();
  expect((await request.post(`/api/letter-drafts/${id}/print-preview`, { data: { snapshotId: snapshot.id, revision: 1, sourceSha256: sha256 } })).status()).toBe(201);
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    expect((await db.query("SELECT id FROM uploaded_letter_drafts WHERE id = $1", [id])).rowCount).toBe(1);
    expect((await db.query("SELECT id FROM uploaded_letter_snapshots WHERE draft_id = $1", [id])).rowCount).toBe(1);
    expect((await db.query("SELECT id FROM uploaded_letter_previews WHERE draft_id = $1", [id])).rowCount).toBe(1);
    expect((await request.post("/api/privacy/delete", { data: { confirm: "VERWIJDEREN" } })).status()).toBe(200);
    expect((await db.query("SELECT id FROM uploaded_letter_drafts WHERE id = $1", [id])).rowCount).toBe(0);
    expect((await db.query("SELECT id FROM uploaded_letter_snapshots WHERE draft_id = $1", [id])).rowCount).toBe(0);
    expect((await db.query("SELECT id FROM uploaded_letter_previews WHERE draft_id = $1", [id])).rowCount).toBe(0);
    expect((await request.get("/api/privacy/export")).status()).toBe(401);
  } finally { await db.end(); }
});


test("a concurrent address edit never leaves a stale saved preview", async ({ request }) => {
  const { randomUUID, createHash } = await import("node:crypto");
  expect((await request.post("/api/auth/register", { data: { name: "Preview Race", email: `preview-race-${randomUUID()}@example.invalid`, password: randomUUID() } })).status()).toBe(201);
  const original = makePdf();
  const sha256 = createHash("sha256").update(original).digest("hex");
  const uploaded = await request.post("/api/letter-drafts", { multipart: { file: { name: "race.pdf", mimeType: "application/pdf", buffer: original }, senderAddress: "Sender", recipientAddress: "Recipient" } });
  expect(uploaded.status()).toBe(201);
  const { id } = await uploaded.json();
  expect((await request.post(`/api/letter-drafts/${id}/source-review`, { data: { revision: 1, sha256, acknowledged: true } })).status()).toBe(200);
  const snapshotResponse = await request.post(`/api/letter-drafts/${id}/snapshots`, { data: { revision: 1, sha256 } });
  expect(snapshotResponse.status()).toBe(201);
  const snapshot = await snapshotResponse.json();
  const [preview, edit] = await Promise.all([
    request.post(`/api/letter-drafts/${id}/print-preview`, { data: { revision: 1, snapshotId: snapshot.id, sourceSha256: sha256 } }),
    request.patch(`/api/letter-drafts/${id}`, { data: { revision: 1, senderAddress: "Sender", recipientAddress: "Changed" } }),
  ]);
  expect(edit.status()).toBe(200);
  expect([201, 409]).toContain(preview.status());
  expect((await request.get(`/api/letter-drafts/${id}/print-preview`)).status()).toBe(404);
  expect((await request.get(`/api/letter-drafts/${id}/print-preview/pdf`)).status()).toBe(404);
  expect((await (await request.get("/api/privacy/export")).json()).uploadedLetterPreviews).toEqual([]);
});


test("signed-in PDF preview continues to guest checkout with the same uploaded original", async ({ page }) => {
  test.setTimeout(180_000);
  const account = await page.request.post("/api/auth/register", {
    data: { name: "Guest Checkout Bridge", email: `guest-bridge-${randomUUID()}@example.invalid`, password: randomUUID() },
  });
  expect(account.status()).toBe(201);
  // Compile the destination and PDF.js assets before an interactive route
  // transition; Next dev may HMR-refresh the page while these load for the first time.
  expect((await page.request.get("/bestellen")).status()).toBe(200);
  expect((await page.request.get("/api/pdf-worker")).status()).toBe(200);
  expect((await page.request.get("/api/pdf-standard-fonts/LiberationSans-Regular.ttf")).status()).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/brief-upload", { waitUntil: "networkidle" });
  const acceptCookies = page.getByRole("button", { name: "Akkoord" });
  if (await acceptCookies.isVisible()) {
    await acceptCookies.click();
    await expect(acceptCookies).toBeHidden();
  }
  await expect(page.getByRole("heading", { name: "Eigen brief uploaden" })).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.locator('label[for="letter-pdf"]').click();
  await (await chooser).setFiles({ name: "order-source.pdf", mimeType: "application/pdf", buffer: makePdf(false, true) });
  await expect(page.getByRole("heading", { name: "Wil je deze PDF per post laten versturen?" })).toBeVisible({ timeout: 60_000 });
  // Wait until the original finished rendering (page count known) so the bridge upload is not racing pdf.js.
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Verder met deze PDF bestellen" }).click();
  await expect(page).toHaveURL(`${baseURL}/bestellen`, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Controleer het originele document" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Pagina 1 / 2")).toBeVisible();
  await expect(page.locator(".guest-flow-progress li")).toHaveCount(6);
  await expect(page.locator('.guest-flow-progress li[aria-current="step"]')).toHaveAttribute("aria-label", "3. Voorbeeld");
});

test("PDF standard fonts and licence files are same-origin allowlisted assets", async ({ request }) => {
  const { createRequire } = await import("node:module");
  const { readFile } = await import("node:fs/promises");
  const require = createRequire(`${process.cwd()}/package.json`);
  for (const name of ["LiberationSans-Regular.ttf", "FoxitSerif.pfb", "LICENSE_FOXIT", "LICENSE_LIBERATION"]) {
    const response = await request.get(`/api/pdf-standard-fonts/${name}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(await response.body()).toEqual(await readFile(require.resolve(`pdfjs-dist/standard_fonts/${name}`)));
  }
  for (const name of ["other.ttf", "package.json", "FoxitSerif.pfb.bak", "%2e%2e%2fpackage.json"]) {
    expect((await request.get(`/api/pdf-standard-fonts/${name}`)).status()).toBe(404);
  }
});
