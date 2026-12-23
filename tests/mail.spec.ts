import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { Pool } from "pg";
import { isValidBarcode } from "../src/lib/mail/barcode";
import { testDatabaseUrl } from "./global-setup";

const letter = {
  recipient_type: "business",
  recipient_lines: ["Beispiel Versicherung AG", "Frau Erika Beispiel", "Musterweg 1", "12345 Musterstadt"],
  sender: { name: "Max Muster", street: "Beispielweg 7", postal_code: "15230", city: "Frankfurt (Oder)" },
  subject: "Ihre Nachricht", paragraphs: ["Musterschreiben mit erfundenen Angaben."], signer_name: "Max Muster",
};

async function admin(request: APIRequestContext) {
  expect((await request.post("/api/admin/login", { data: { password: "playwright-validation-only" } })).status()).toBe(200);
}
async function create(request: APIRequestContext) {
  const response = await request.post("/v1/mail-items", { data: letter });
  expect(response.status()).toBe(201);
  return response.json();
}
const move = (request: APIRequestContext, barcode: string, target: string, key: string = randomUUID()) =>
  request.post(`/v1/mail-items/${barcode}/scan`, { data: { target_status: target, station: "outbox-bin-a", operator_id: "op-01", idempotency_key: key } });

test("the mail API is closed without credentials", async ({ request }) => {
  for (const response of [
    await request.post("/v1/mail-items", { data: letter }),
    await request.get("/v1/mail-items?status=CREATED"),
    await request.get("/v1/mail-items/CB26-0048194/pdf"),
    await move(request, "CB26-0048194", "PRINTED"),
    await request.post("/v1/integrations/paperless/link", { data: { barcode: "CB26-0048194", paperless_doc_id: 1 } }),
    await request.get("/v1/mail-items?status=CREATED", { headers: { Authorization: `Bearer ${"x".repeat(40)}` } }),
  ]) expect(response.status()).toBe(401);
});

test("create, download, scan idempotently, list the bin and link the archive", async ({ request }) => {
  await admin(request);
  const [first, second] = await Promise.all([create(request), create(request)]);
  expect(first.barcode).not.toBe(second.barcode);
  expect(isValidBarcode(first.barcode)).toBe(true);
  expect(first.status).toBe("CREATED");

  const pdf = await request.get(first.pdf_url);
  expect(pdf.headers()["x-mail-barcode"]).toBe(first.barcode);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const { createHash } = await import("node:crypto");
  expect(createHash("sha256").update(await pdf.body()).digest("hex")).toBe(first.pdf_sha256);

  expect((await move(request, first.barcode, "DISPATCHED")).status()).toBe(409);
  expect((await (await move(request, first.barcode, "DISPATCHED")).json()).error).toBe("invalid_transition");
  expect((await move(request, first.barcode, "PRINTED")).status()).toBe(200);

  // The same key sent five times at once: one log row, five successes.
  const key = randomUUID();
  const replies = await Promise.all(Array.from({ length: 5 }, () => move(request, first.barcode, "READY_FOR_PICKUP", key)));
  expect(replies.map((r) => r.status())).toEqual([200, 200, 200, 200, 200]);
  expect((await Promise.all(replies.map((r) => r.json()))).filter((body) => !body.duplicate)).toHaveLength(1);
  expect((await (await move(request, first.barcode, "READY_FOR_PICKUP")).json()).error).toBe("already_in_status");
  expect((await (await move(request, second.barcode, "PRINTED", key)).json()).error).toBe("idempotency_conflict");

  const bin = await (await request.get("/v1/mail-items?status=READY_FOR_PICKUP")).json();
  expect(bin.items.map((item: { barcode: string }) => item.barcode)).toContain(first.barcode);
  expect(bin.items[0]).not.toHaveProperty("pdf_data");

  expect((await move(request, "CB26-0048197", "PRINTED")).status()).toBe(422);
  expect((await move(request, "CB99-9999998", "PRINTED")).status()).toBeGreaterThanOrEqual(404);

  const link = await request.post("/v1/integrations/paperless/link", { data: { barcode: first.barcode, paperless_doc_id: 42 } });
  expect(await link.json()).toEqual({ barcode: first.barcode, paperless_doc_id: 42, adapter: "mock" });
  expect((await request.post("/v1/integrations/paperless/link", { data: { barcode: first.barcode, paperless_doc_id: 43 } })).status()).toBe(409);

  const pool = new Pool({ connectionString: testDatabaseUrl() });
  try {
    const log = await pool.query("SELECT from_status, to_status FROM mail_scan_events WHERE barcode = $1 ORDER BY scanned_at", [first.barcode]);
    expect(log.rows).toEqual([{ from_status: "CREATED", to_status: "PRINTED" }, { from_status: "PRINTED", to_status: "READY_FOR_PICKUP" }]);
    await expect(pool.query("UPDATE mail_scan_events SET operator_id = 'x' WHERE barcode = $1", [first.barcode])).rejects.toThrow(/append-only/);
    await expect(pool.query("DELETE FROM mail_scan_events WHERE barcode = $1", [first.barcode])).rejects.toThrow(/append-only/);
    const stored = await pool.query("SELECT pdf_data FROM mail_items WHERE barcode = $1", [first.barcode]);
    expect(stored.rows[0].pdf_data.toString("utf8").startsWith("enc:v1:")).toBe(true);
  } finally {
    await pool.end();
  }
});

test("invalid letters are refused with a code", async ({ request }) => {
  await admin(request);
  const refused = async (change: Record<string, unknown>) => (await (await request.post("/v1/mail-items", { data: { ...letter, ...change } })).json()).error;
  expect(await refused({ subject: "Betreff: Test" })).toBe("subject_has_betreff");
  expect(await refused({ postage_mode: "LIVE_DV" })).toBe("live_postage_not_supported");
  expect(await refused({ recipient_lines: ["a", "b", "c", "d", "12345 e"] })).toBe("invalid_input");
});

test("scan station: wedge input, green and red feedback, bin counter", async ({ page }) => {
  await admin(page.request);
  const item = await create(page.request);
  await move(page.request, item.barcode, "PRINTED");
  await page.goto("/admin/post-scan");
  const input = page.getByRole("textbox", { name: "Barcode" });
  const status = page.getByRole("status");
  const counter = page.getByTestId("bin-count");
  await expect(counter).toHaveText(/^\d+$/);
  const before = Number(await counter.textContent());

  await input.fill(item.barcode.replace("-", "/")); // wrong keyboard layout on the scanner
  await input.press("Enter");
  await expect(status).toHaveAttribute("data-ok", "true");
  await expect(counter).toHaveText(String(before + 1));
  await expect(input).toBeFocused();

  await input.fill(item.barcode);
  await input.press("Enter");
  await expect(status).toContainText("Al geregistreerd");
  await expect(status).toHaveAttribute("data-ok", "false");

  await page.getByText("Meenemen (uitscannen)").click();
  await input.fill(item.barcode);
  await input.press("Enter");
  await expect(status).toHaveAttribute("data-ok", "true");
  await expect(counter).toHaveText(String(before));
});
