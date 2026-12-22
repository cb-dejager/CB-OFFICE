import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { jsPDF } from "jspdf";
import { expect, test } from "@playwright/test";
import { db } from "../src/db";
import { personalProfiles, uploadedLetterDrafts, users } from "../src/db/schema";

const baseURL = "http://localhost:3000";
test.use({ baseURL });

test("legacy personal profile migrates to encrypted server storage and is removed from browser storage", async ({ page }) => {
  const email = `profile-storage-${randomUUID()}@example.invalid`;
  const password = randomUUID();
  const registration = await page.request.post("/api/auth/register", {
    data: { name: "Synthetic Profile Owner", email, password },
  });
  expect(registration.status()).toBe(201);
  const { user } = await registration.json() as { user: { id: string; email: string } };
  const legacyKey = `postai.profile.v2.${user.id}`;
  const syntheticProfile = {
    fullName: "Synthetic Migration Person",
    street: "Teststraße 9",
    postalCode: "10115",
    city: "Berlin",
    country: "DE",
    email,
    phone: "+49 30 0000000",
    birthDate: "01.01.1990",
    references: [{ id: "synthetic-ref", label: "Synthetic marker", value: "MIGRATION-ONLY-7841" }],
    signatureDataUrl: null,
  };
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify(value));
  }, { key: legacyKey, value: syntheticProfile });

  try {
    await page.goto("/profiel");
    await expect(page.locator("#fullName")).toHaveValue(syntheticProfile.fullName);
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), legacyKey)).toBeNull();

    const response = await page.request.get("/api/profile");
    expect(response.status()).toBe(200);
    expect((await response.json()).profile).toEqual(syntheticProfile);

    const [stored] = await db.select({ encryptedData: personalProfiles.encryptedData })
      .from(personalProfiles).where(eq(personalProfiles.userId, user.id)).limit(1);
    expect(stored?.encryptedData).toMatch(/^enc:v1:/);
    expect(stored?.encryptedData).not.toContain(syntheticProfile.fullName);
    expect(stored?.encryptedData).not.toContain("MIGRATION-ONLY-7841");

    const exportResponse = await page.request.get("/api/privacy/export");
    expect(exportResponse.status()).toBe(200);
    expect((await exportResponse.json()).personalProfile).toEqual(syntheticProfile);
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("uploaded source PDFs stay encrypted at rest and export as the exact original bytes", async ({ page }) => {
  const email = `encrypted-pdf-${randomUUID()}@example.invalid`;
  const registration = await page.request.post("/api/auth/register", {
    data: { name: "Synthetic PDF Owner", email, password: randomUUID() },
  });
  expect(registration.status()).toBe(201);
  const { user } = await registration.json() as { user: { id: string } };
  const pdf = new jsPDF();
  pdf.text("SYNTHETIC-PRIVATE-PDF-9382", 20, 20);
  const original = Buffer.from(pdf.output("arraybuffer"));

  try {
    const savedResponse = await page.request.post("/api/letter-drafts", {
      multipart: { file: { name: "synthetic.pdf", mimeType: "application/pdf", buffer: original } },
    });
    expect(savedResponse.status()).toBe(201);
    const saved = await savedResponse.json() as { id: string; sha256: string; pdfSize: number };

    const [stored] = await db.select({ pdfData: uploadedLetterDrafts.pdfData })
      .from(uploadedLetterDrafts).where(eq(uploadedLetterDrafts.id, saved.id)).limit(1);
    expect(stored?.pdfData.toString("utf8")).toMatch(/^enc:v1:/);
    expect(stored?.pdfData.toString("utf8")).not.toContain("SYNTHETIC-PRIVATE-PDF-9382");

    const download = await page.request.get(`/api/letter-drafts/${saved.id}`);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(original);

    const exported = await page.request.get("/api/privacy/export");
    expect(exported.status()).toBe(200);
    const data = await exported.json();
    expect(Buffer.from(data.uploadedLetterDrafts[0].pdfBase64, "base64")).toEqual(original);
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("shared demo profiles are never persisted to a server account", async ({ page }) => {
  const login = await page.request.post("/api/auth/login", {
    data: { email: "demo@postai.app", password: "demo1234" },
  });
  expect(login.status()).toBe(200);
  const me = await page.request.get("/api/auth/me");
  const { user } = await me.json() as { user: { id: string } };
  const profile = {
    fullName: "Synthetic Visitor Only", street: "Teststraße 1", postalCode: "10115", city: "Berlin",
    country: "DE", email: "visitor@example.invalid", phone: "", birthDate: "", references: [], signatureDataUrl: null,
  };
  expect((await page.request.get("/api/profile")).status()).toBe(200);
  expect((await (await page.request.get("/api/profile")).json()).profile).toBeNull();
  expect((await page.request.put("/api/profile", { data: profile })).status()).toBe(403);
  const [stored] = await db.select({ userId: personalProfiles.userId })
    .from(personalProfiles).where(eq(personalProfiles.userId, user.id)).limit(1);
  expect(stored).toBeUndefined();
});

test("personal profile endpoint refuses unauthenticated reads and writes", async ({ request }) => {
  expect((await request.get(`${baseURL}/api/profile`)).status()).toBe(401);
  expect((await request.put(`${baseURL}/api/profile`, { data: {} })).status()).toBe(401);
});
