import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { jsPDF } from "jspdf";
import { db } from "../src/db";
import { guestOrderDrafts, guestOrderSessions, orders } from "../src/db/schema";

const baseURL = "http://localhost:3000";
test.use({ baseURL });

function makePdf() {
  const pdf = new jsPDF();
  pdf.text([
    "Absender: Anna Meyer",
    "Hauptstrasse 1",
    "10115 Berlin",
    "",
    "Empfaenger: Firma Test",
    "Beispielweg 2",
    "50667 Koeln",
    "",
    "Original document marker for integrity checks.",
  ], 20, 20);
  return Buffer.from(pdf.output("arraybuffer"));
}

const sender = {
  name: "Anna Meyer",
  street: "Hauptstrasse 1",
  postalCode: "10115",
  city: "Berlin",
  country: "DE",
  email: "anna-guest@example.invalid",
  phone: "",
};
const recipient = {
  name: "Firma Test",
  line1: "Beispielweg 2",
  line2: "50667 Koeln",
  country: "DE",
};

test("public guest order page collects identity before revealing the six-step upload flow", async ({ page }) => {
  await page.goto("/bestellen");
  await expect(page.getByRole("heading", { name: "Hoe mogen we je noemen?" })).toBeVisible();
  await expect(page.getByLabel("Voornaam")).toBeVisible();
  await expect(page.locator("#guest-pdf")).toHaveCount(0);
  await expect(page.locator(".guest-flow-progress")).toContainText("1 / 6");
  await expect(page.locator(".guest-flow-progress ol li")).toHaveCount(6);

  await page.getByLabel("Voornaam").fill("Ada");
  await page.getByRole("button", { name: "Verder" }).click();
  await expect(page.getByRole("heading", { name: "En je achternaam?" })).toBeVisible();
  await page.getByLabel("Achternaam").fill("Lovelace");
  await page.getByRole("button", { name: "Verder" }).click();
  await expect(page.getByRole("heading", { name: "Vanuit welk land verstuur je?" })).toBeVisible();
  await page.getByRole("radio", { name: "Nederland" }).click();
  await page.getByRole("button", { name: "Begin mijn bestelling" }).click();
  await expect(page.getByRole("heading", { name: "Kies je originele PDF" })).toBeVisible();
  await expect(page.locator("#guest-pdf")).toBeEnabled();
  await expect(page.locator(".guest-flow-progress")).toContainText("2 / 6");
});

test("guest upload, address revision, original integrity review and Stripe readiness are session-bound", async ({ request }) => {
  const original = makePdf();
  const upload = await request.post("/api/guest-checkout/draft", {
    headers: { Origin: baseURL },
    multipart: {
      file: { name: "original.pdf", mimeType: "application/pdf", buffer: original },
      senderName: "Anna Meyer",
      senderCountry: "NL",
    },
  });
  expect(upload.status()).toBe(201);
  expect(upload.headers()["cache-control"]).toContain("no-store");
  const uploaded = await upload.json() as {
    id: string;
    revision: number;
    sha256: string;
    pageCount: number;
    sender: { name: string; country: string };
    recipient: { country: string };
  };
  expect(uploaded.revision).toBe(1);
  expect(uploaded.sender).toMatchObject({ name: "Anna Meyer", country: "NL" });
  expect(uploaded.recipient.country).toBe("NL");
  expect(uploaded.pageCount).toBe(1);
  expect(uploaded.sha256).toBe(createHash("sha256").update(original).digest("hex"));

  const draftResponse = await request.get("/api/guest-checkout/draft");
  expect(draftResponse.status()).toBe(200);
  const draft = await draftResponse.json() as { id: string; filename: string; revision: number; sender: { name: string; country: string; email: string }; recipient: { country: string } };
  expect(draft).toMatchObject({
    id: uploaded.id,
    filename: "original.pdf",
    revision: 1,
    sender: { name: "Anna Meyer", country: "NL", email: "" },
    recipient: { country: "NL" },
  });

  const source = await request.get("/api/guest-checkout/draft/source");
  expect(source.status()).toBe(200);
  expect(await source.body()).toEqual(original);
  expect(source.headers()["content-type"]).toContain("application/pdf");

  const updated = await request.patch("/api/guest-checkout/draft", {
    headers: { Origin: baseURL },
    data: { revision: 1, sender, recipient },
  });
  expect(updated.status()).toBe(200);
  expect((await updated.json()).revision).toBe(2);

  const review = await request.post("/api/guest-checkout/review", {
    headers: { Origin: baseURL },
    data: { revision: 2, sha256: uploaded.sha256, acknowledged: true },
  });
  expect(review.status()).toBe(200);
  expect((await review.json()).reviewedAt).toBeTruthy();

  const checkout = await request.post("/api/guest-checkout", {
    headers: { Origin: baseURL },
    data: { shippingMethod: "standard", termsAccepted: true },
  });
  expect(checkout.status()).toBe(503);
  expect((await checkout.json()).error).toBe("payments_not_ready");

  const [storedDraft] = await db.select().from(guestOrderDrafts).where(eq(guestOrderDrafts.id, uploaded.id)).limit(1);
  expect(storedDraft).toBeTruthy();
  expect(Buffer.from(storedDraft!.pdfData).toString("utf8")).toMatch(/^enc:v1:/);
  expect(Buffer.from(storedDraft!.pdfData).includes(Buffer.from("Original document marker"))).toBe(false);
  expect(storedDraft!.encryptedData).toMatch(/^enc:v1:/);
  expect(storedDraft!.encryptedData).not.toContain(sender.email);
  const linkedOrders = await db.select({ id: orders.id }).from(orders).where(eq(orders.guestSessionId, storedDraft!.guestSessionId));
  expect(linkedOrders).toHaveLength(0);

  await db.delete(guestOrderSessions).where(eq(guestOrderSessions.id, storedDraft!.guestSessionId));
});
