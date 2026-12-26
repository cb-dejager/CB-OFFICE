import assert from "node:assert/strict";
import test from "node:test";
import { listArchive, paperlessArchiveConfigFromEnv } from "../src/lib/paperless/archive.ts";

test("paperlessArchiveConfigFromEnv returns null when unconfigured", () => {
  assert.equal(paperlessArchiveConfigFromEnv({}), null);
  assert.equal(paperlessArchiveConfigFromEnv({ PAPERLESS_URL: "https://paperless.internal" }), null);
});

test("paperlessArchiveConfigFromEnv supports both direct and UPLOAD_ fallback env vars", () => {
  const direct = paperlessArchiveConfigFromEnv({
    PAPERLESS_URL: "https://paperless.internal///",
    PAPERLESS_TOKEN: "tok-direct",
  });
  assert.deepEqual(direct, { base: "https://paperless.internal", token: "tok-direct" });

  const fallback = paperlessArchiveConfigFromEnv(
    {
      PAPERLESS_UPLOAD_URL: "https://upload.internal/",
      PAPERLESS_UPLOAD_TOKEN_FILE: "/run/secrets/paperless",
    },
    () => "  tok-from-file \n",
  );
  assert.deepEqual(fallback, { base: "https://upload.internal", token: "tok-from-file" });
});

test("listArchive returns configured:false when env is missing", async () => {
  const status = await listArchive("finanzamt", 1, { env: {} });
  assert.deepEqual(status, { configured: false });
});

test("listArchive maps correspondents, document types and tags safely", async () => {
  const seenUrls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);
    if (url.includes("/api/documents/")) {
      return new Response(
        JSON.stringify({
          count: 1,
          results: [
            {
              id: 7,
              title: "Finanzamt Bescheid",
              created: "2026-12-01T10:00:00Z",
              correspondent: 2,
              document_type: 5,
              tags: [10, 99],
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.includes("/api/correspondents/")) {
      return new Response(JSON.stringify({ results: [{ id: 2, name: "Finanzamt Steinfurt" }] }), { status: 200 });
    }
    if (url.includes("/api/document_types/")) {
      return new Response(JSON.stringify({ results: [{ id: 5, name: "Bescheid" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ results: [{ id: 10, name: "Steuer" }] }), { status: 200 });
  };

  const status = await listArchive("  bescheid  ", 2, {
    env: { PAPERLESS_URL: "https://paperless.internal", PAPERLESS_TOKEN: "secret-tok" },
    fetcher: fakeFetch,
  });

  assert.equal(status.configured, true);
  if (status.configured && status.ok) {
    assert.equal(status.total, 1);
    assert.equal(status.page, 2);
    assert.deepEqual(status.results, [
      {
        id: 7,
        title: "Finanzamt Bescheid",
        created: "2026-12-01T10:00:00Z",
        correspondent: "Finanzamt Steinfurt",
        documentType: "Bescheid",
        tags: ["Steuer"],
      },
    ]);
  } else {
    assert.fail("Expected ok archive status");
  }
  assert.ok(seenUrls.some((url) => url.includes("title_content=bescheid") && url.includes("page=2")));
});

test("listArchive reports upstream failures cleanly without throwing", async () => {
  const status = await listArchive("", 1, {
    env: { PAPERLESS_URL: "https://paperless.internal", PAPERLESS_TOKEN: "secret-tok" },
    fetcher: async () => new Response("nope", { status: 503 }),
  });
  assert.deepEqual(status, { configured: true, ok: false, reason: "paperless_http_503" });
});
