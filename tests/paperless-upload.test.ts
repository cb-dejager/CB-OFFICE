import assert from "node:assert/strict";
import { test } from "node:test";
import { archiveUploadSafely, paperlessUploadConfigFromEnv, uploadToPaperless } from "../src/lib/paperless/upload";

const file = { buffer: Buffer.from("%PDF-1.4 test"), fileName: "kpn.pdf", mimeType: "application/pdf" };

test("geen URL = niet geconfigureerd (geen fout)", () => {
  assert.equal(paperlessUploadConfigFromEnv({}), null);
});

test("URL zonder token = fout, nooit stil overslaan", () => {
  assert.throws(() => paperlessUploadConfigFromEnv({ PAPERLESS_UPLOAD_URL: "https://p.example/" }), /paperless_token_missing/);
});

test("token uit bestand, slash achteraan verwijderd", () => {
  const config = paperlessUploadConfigFromEnv(
    { PAPERLESS_UPLOAD_URL: "https://p.example/", PAPERLESS_UPLOAD_TOKEN_FILE: "/run/x" },
    () => "abc123\n",
  );
  assert.deepEqual(config, { url: "https://p.example", token: "abc123" });
});

test("upload gaat naar post_document met token en geeft taak-id", async () => {
  let seenUrl = "";
  let seenAuth = "";
  const fetcher = (async (url: string, init?: RequestInit) => {
    seenUrl = url;
    seenAuth = (init?.headers as Record<string, string>).Authorization;
    return new Response(JSON.stringify("task-uuid-1"), { status: 200 });
  }) as typeof fetch;
  const result = await uploadToPaperless({ url: "https://p.example", token: "t" }, file, "Test", fetcher);
  assert.equal(seenUrl, "https://p.example/api/documents/post_document/");
  assert.equal(seenAuth, "Token t");
  assert.deepEqual(result, { status: "queued", taskId: "task-uuid-1" });
});

test("duplicaat wordt herkend en niet als fout gelogd", async () => {
  const fetcher = (async () => new Response("The document is a duplicate", { status: 400 })) as typeof fetch;
  assert.deepEqual(await uploadToPaperless({ url: "https://p", token: "t" }, file, "x", fetcher), { status: "duplicate" });
});

test("serverfout en onbereikbaar geven failed", async () => {
  const bad = (async () => new Response("err", { status: 500 })) as typeof fetch;
  assert.deepEqual(await uploadToPaperless({ url: "https://p", token: "t" }, file, "x", bad), { status: "failed", reason: "http_500" });
  const down = (async () => { throw new Error("net"); }) as typeof fetch;
  assert.deepEqual(await uploadToPaperless({ url: "https://p", token: "t" }, file, "x", down), { status: "failed", reason: "unreachable" });
});

test("archiveUploadSafely gooit nooit en slaat over zonder config", async () => {
  assert.deepEqual(await archiveUploadSafely(file, "x", {}), { status: "skipped", reason: "not_configured" });
  const broken = await archiveUploadSafely(file, "x", { PAPERLESS_UPLOAD_URL: "https://p" });
  assert.equal(broken.status, "failed");
});
