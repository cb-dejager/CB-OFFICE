import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractAuthentikCookies,
  fetchAuthentikCurrentUser,
  isAuthentikAdmin,
  normalizeAuthentikBaseUrl,
  proxyAuthentikFlow,
  resolveAuthentikFlowSlug,
  sanitizeFlowSlug,
  type AuthentikServerConfig,
} from "../src/lib/auth/authentik";
import { parseChallenge } from "../src/lib/auth/authentik-client";
import { GET as getConfig } from "../src/app/api/auth/authentik/config/route";
import { GET as getFlow, POST as postFlow } from "../src/app/api/auth/authentik/flow/route";
import { POST as completeAuth } from "../src/app/api/auth/authentik/complete/route";
import { POST as adminLogin } from "../src/app/api/admin/login/route";

const sampleConfig: AuthentikServerConfig = {
  baseUrl: "https://idp.example.invalid",
  origin: "https://idp.example.invalid",
  flowSlug: "default-authentication-flow",
  enrollmentFlowSlug: "signup-flow",
  invalidationFlowSlug: "default-invalidation-flow",
  adminGroup: "postai-admins",
};

test("normalizeAuthentikBaseUrl accepts http(s) and rejects invalid protocols", () => {
  assert.deepEqual(normalizeAuthentikBaseUrl("https://idp.example.invalid///"), {
    baseUrl: "https://idp.example.invalid",
    origin: "https://idp.example.invalid",
  });
  assert.deepEqual(normalizeAuthentikBaseUrl("http://localhost:9000/auth/"), {
    baseUrl: "http://localhost:9000/auth",
    origin: "http://localhost:9000",
  });
  assert.equal(normalizeAuthentikBaseUrl("javascript:alert(1)"), null);
  assert.equal(normalizeAuthentikBaseUrl("not-a-url"), null);
  assert.equal(normalizeAuthentikBaseUrl(""), null);
});

test("sanitizeFlowSlug and resolveAuthentikFlowSlug block path traversal", () => {
  assert.equal(sanitizeFlowSlug("passkey-login", "fallback"), "passkey-login");
  assert.equal(sanitizeFlowSlug("../admin/users", "fallback"), "fallback");
  assert.equal(sanitizeFlowSlug("a/b", "fallback"), "fallback");
  assert.equal(resolveAuthentikFlowSlug(sampleConfig, "login"), "default-authentication-flow");
  assert.equal(resolveAuthentikFlowSlug(sampleConfig, "enrollment"), "signup-flow");
  assert.equal(resolveAuthentikFlowSlug(sampleConfig, "invalidation"), "default-invalidation-flow");
});

test("extractAuthentikCookies bridges session and csrf cookies only", () => {
  const headers = new Headers();
  headers.append("set-cookie", "authentik_session=sess123; HttpOnly; Path=/; Secure");
  headers.append("set-cookie", "authentik_csrf=csrf456; Path=/; SameSite=Lax");
  headers.append("set-cookie", "unrelated=ignore; Path=/");
  assert.deepEqual(extractAuthentikCookies(headers), {
    session: "sess123",
    csrf: "csrf456",
  });
});

test("isAuthentikAdmin is fail-closed and matches configured group case-insensitively", () => {
  const baseProfile = {
    pk: 1,
    username: "user",
    email: "user@example.invalid",
    name: "User",
    groups: ["Users", "PostAI-Admins"],
    isSuperuser: false,
  };
  assert.equal(isAuthentikAdmin(sampleConfig, baseProfile), true);
  assert.equal(isAuthentikAdmin({ ...sampleConfig, adminGroup: null }, baseProfile), false);
  assert.equal(
    isAuthentikAdmin(sampleConfig, { ...baseProfile, groups: ["Users"], isSuperuser: true }),
    false,
  );
});

test("parseChallenge maps Authentik stages including webauthn validation and registration", () => {
  const identify = parseChallenge({
    component: "ak-stage-identification",
    password_fields: false,
    flow_info: { title: "Welkom" },
    response_errors: { uid_field: [{ string: "Onbekend adres" }] },
  });
  assert.equal(identify.kind, "identify");
  assert.equal(identify.title, "Welkom");
  assert.equal(identify.passwordFields, false);
  assert.deepEqual(identify.errors.uid_field, ["Onbekend adres"]);

  const webauthn = parseChallenge({
    component: "ak-stage-authenticator-validate",
    device_challenges: [{ device_class: "webauthn", name: "Passkey" }],
    webauthn_challenge: { challenge: "abc" },
  });
  assert.equal(webauthn.kind, "webauthn");
  assert.ok(webauthn.webauthn);

  const webauthnReg = parseChallenge({
    component: "ak-stage-authenticator-webauthn",
    registration: { challenge: "xyz" },
  });
  assert.equal(webauthnReg.kind, "webauthn_register");
  assert.ok(webauthnReg.webauthnRegistration);

  const redirect = parseChallenge({ component: "xak-flow-redirect", to: "/if/user/" });
  assert.equal(redirect.kind, "redirect");
  assert.equal(redirect.redirectTo, "/if/user/");
});

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T> | T): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(prev)) {
        if (prev[key] === undefined) delete process.env[key];
        else process.env[key] = prev[key];
      }
    });
}

test("Authentik config and flow routes fail closed when AUTHENTIK_URL is unset", async () => {
  await withEnv(
    { AUTHENTIK_URL: undefined, AUTHENTIK_ENROLLMENT_FLOW_SLUG: undefined },
    async () => {
      const cfgRes = await getConfig();
      assert.equal(cfgRes.status, 200);
      assert.deepEqual(await cfgRes.json(), {
        enabled: false,
        enrollmentEnabled: false,
        flowSlug: null,
      });

      const flowRes = await getFlow(new Request("https://office.invalid/api/auth/authentik/flow"));
      assert.equal(flowRes.status, 503);

      const postRes = await postFlow(
        new Request("https://office.invalid/api/auth/authentik/flow", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ component: "ak-stage-identification" }),
        }),
      );
      assert.equal(postRes.status, 503);

      const completeRes = await completeAuth(
        new Request("https://office.invalid/api/auth/authentik/complete", { method: "POST" }),
      );
      assert.equal(completeRes.status, 503);
    },
  );
});

test("Authentik flow route rejects disallowed flow query values", async () => {
  await withEnv({ AUTHENTIK_URL: "https://idp.example.invalid" }, async () => {
    const res = await getFlow(
      new Request("https://office.invalid/api/auth/authentik/flow?flow=../../admin"),
    );
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "invalid_flow" });
  });
});

test("Authentik flow POST rejects unknown body keys and oversized payloads", async () => {
  await withEnv({ AUTHENTIK_URL: "https://idp.example.invalid" }, async () => {
    const unknownKeyRes = await postFlow(
      new Request("https://office.invalid/api/auth/authentik/flow?flow=login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ component: "ak-stage-identification", __proto_evil__: "nope" }),
      }),
    );
    assert.equal(unknownKeyRes.status, 400);
    assert.deepEqual(await unknownKeyRes.json(), { error: "invalid_input" });

    const oversizedRes = await postFlow(
      new Request("https://office.invalid/api/auth/authentik/flow?flow=login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ component: "ak-stage-password", password: "a".repeat(33_000) }),
      }),
    );
    assert.equal(oversizedRes.status, 400);
    assert.deepEqual(await oversizedRes.json(), { error: "invalid_input" });
  });
});

test("Authentik complete route returns 401 when no bridged Authentik session cookie exists", async () => {
  await withEnv({ AUTHENTIK_URL: "https://idp.example.invalid" }, async () => {
    const res = await completeAuth(
      new Request("https://office.invalid/api/auth/authentik/complete", { method: "POST" }),
    );
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: "unauthorized" });
  });
});

test("POST /api/admin/login fails closed with 503 when ADMIN_PASSWORD is unset", async () => {
  await withEnv({ ADMIN_PASSWORD: undefined }, async () => {
    const res = await adminLogin(
      new Request("https://office.invalid/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "anything" }),
      }),
    );
    assert.equal(res.status, 503);
  });
});

test("proxyAuthentikFlow forwards bridged session/CSRF headers to the configured flow slug", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedHeaders: Headers | null = null;
  let capturedBody = "";

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = new Headers(init?.headers);
    capturedBody = typeof init?.body === "string" ? init.body : "";
    return new Response(JSON.stringify({ component: "ak-stage-password" }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "set-cookie": "authentik_session=next-sess; HttpOnly; Path=/; Secure",
      },
    });
  }) as typeof fetch;

  try {
    const req = new Request("https://office.invalid/api/auth/authentik/flow", {
      method: "POST",
      headers: {
        cookie: "postai_ak_session=old-sess; postai_ak_csrf=tok123",
      },
    });
    const out = await proxyAuthentikFlow(sampleConfig, req, "login", "POST", {
      component: "ak-stage-identification",
      uid_field: "alice@example.invalid",
    });

    assert.equal(
      capturedUrl,
      "https://idp.example.invalid/api/v3/flows/executor/default-authentication-flow/",
    );
    assert.equal(capturedHeaders!.get("x-authentik-csrf"), "tok123");
    assert.equal(capturedHeaders!.get("x-csrftoken"), "tok123");
    assert.equal(capturedHeaders!.get("cookie"), "authentik_session=old-sess; authentik_csrf=tok123");
    assert.equal(capturedHeaders!.get("origin"), "https://idp.example.invalid");
    assert.equal(capturedHeaders!.get("referer"), "https://idp.example.invalid/");
    assert.deepEqual(JSON.parse(capturedBody), {
      component: "ak-stage-identification",
      uid_field: "alice@example.invalid",
    });
    assert.equal(out.status, 200);
    assert.equal(out.json.component, "ak-stage-password");
    assert.deepEqual(extractAuthentikCookies(out.headers), { session: "next-sess" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchAuthentikCurrentUser parses groups_obj and rejects demo@postai.app", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        user: {
          pk: 42,
          username: "alice",
          email: "Alice@Example.Invalid",
          name: "Alice Example",
          groups_obj: [{ name: "users" }, { name: "postai-admins" }],
          is_superuser: false,
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  try {
    const req = new Request("https://office.invalid/api/auth/authentik/complete", {
      headers: { cookie: "postai_ak_session=valid" },
    });
    const profile = await fetchAuthentikCurrentUser(sampleConfig, req);
    assert.ok(profile);
    assert.equal(profile.email, "alice@example.invalid");
    assert.equal(profile.name, "Alice Example");
    assert.deepEqual(profile.groups, ["users", "postai-admins"]);
    assert.equal(isAuthentikAdmin(sampleConfig, profile), true);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ user: { email: "demo@postai.app", name: "Demo" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    assert.equal(await fetchAuthentikCurrentUser(sampleConfig, req), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
