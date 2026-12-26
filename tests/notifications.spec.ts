import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
const baseURL = "http://localhost:3000";
test.use({ baseURL });

async function signIn(request: APIRequestContext) {
  const res = await request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } });
  expect(res.status()).toBe(200);
}

test("notifications require a session and validate input", async ({ request }) => {
  expect((await request.get("/api/notifications")).status()).toBe(401);
  expect((await request.post("/api/notifications", { data: { action: "mark_all" } })).status()).toBe(401);

  await signIn(request);
  expect((await request.post("/api/notifications", { data: { action: "nope" } })).status()).toBe(422);
  expect((await request.post("/api/notifications", { data: { action: "mark_read", id: "x" } })).status()).toBe(422);
});

test("paying an order creates a notification that can be marked read", async ({ request }) => {
  await signIn(request);
  const before = await (await request.get("/api/notifications")).json();

  // Own letter with a complete recipient so the preflight passes.
  const created = await request.post("/api/letters", {
    data: {
      title: "Notificatie testbrief",
      subject: "Testbetaling",
      body: "Sehr geehrte Damen und Herren,\n\nTest.\n\nMit freundlichen Grüßen\n\nJan de Vries",
      recipientName: "Finanzamt Aachen",
      recipientLine1: "Lothringerstraße 44",
      recipientLine2: "52070 Aachen",
      sourceKind: "none",
      status: "ready",
    },
  });
  expect(created.status()).toBe(201);
  const letter = await created.json();

  const checkout = await request.post("/api/checkout", {
    data: {
      kind: "letter",
      letterId: letter.id,
      shippingMethod: "standard",
      sender: {
        name: "Jan de Vries",
        street: "Lindenstraße 14",
        postalCode: "52064",
        city: "Aachen",
        country: "DE",
        email: "jan.devries@example.com",
        phone: "+49 241 555 0148",
      },
    },
  });
  expect(checkout.status()).toBe(200);

  const after = await (await request.get("/api/notifications")).json();
  expect(after.items.length).toBeGreaterThan(before.items.length);
  const newest = after.items[0];
  expect(newest.kind).toBe("order_paid");
  expect(newest.payload.title).toBe("Notificatie testbrief");
  expect(newest.readAt).toBeNull();
  expect(after.unread).toBeGreaterThan(0);

  const marked = await request.post("/api/notifications", { data: { action: "mark_read", id: newest.id } });
  expect(marked.status()).toBe(200);
  expect((await marked.json()).items[0].readAt).not.toBeNull();

  const all = await request.post("/api/notifications", { data: { action: "mark_all" } });
  expect(all.status()).toBe(200);
  expect((await all.json()).unread).toBe(0);
});

test("the bell shows the unread counter and the bilingual feed", async ({ page }) => {
  await signIn(page.request);
  await page.goto("/dashboard");

  const bell = page.getByRole("button", { name: "Meldingen openen" });
  // The bell mounts with the hydrated app shell; retry click if hydration lags.
  await expect(bell).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    if ((await bell.getAttribute("aria-expanded")) !== "true") {
      await bell.click();
    }
    await expect(bell).toHaveAttribute("aria-expanded", "true", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Bekijk verzendingen →" })).toBeVisible();
  await expect(page.getByText("Betaling ontvangen · Notificatie testbrief")).toBeVisible();

  // German copy after switching language.
  await page.getByRole("button", { name: "Duits" }).click();
  await page.getByRole("button", { name: "Benachrichtigungen öffnen" }).click();
  await expect(page.getByRole("link", { name: "Sendungen ansehen →" })).toBeVisible();
  await expect(page.getByText("Zahlung eingegangen · Notificatie testbrief")).toBeVisible();
});
