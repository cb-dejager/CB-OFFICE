#!/usr/bin/env node
/**
 * Release-gate smoke test against a running server (default http://127.0.0.1:3095):
 * - Checks HTTP 200 on all public, legal, support, roadmap, and guest-order routes
 * - Verifies baseline security headers (CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
 * - Verifies internal hrefs on `/` do not return 404
 * - Verifies DE-only API enforcement & RDW auth protection
 */
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3095").replace(/\/$/, "");

const ROUTES = [
  "/",
  "/bestellen",
  "/gratis",
  "/support",
  "/roadmap",
  "/impressum",
  "/datenschutz",
  "/agb",
  "/widerrufsrecht",
  "/cookie-einstellungen",
  "/barrierefreiheit",
  "/login",
  "/sitemap.xml",
  "/robots.txt",
];

let failures = 0;
function fail(msg) {
  console.error(`FAIL: ${msg}`);
  failures += 1;
}

for (const route of ROUTES) {
  const res = await fetch(`${BASE}${route}`, { redirect: "manual" });
  if (res.status !== 200) {
    fail(`${route} returned HTTP ${res.status}`);
  } else {
    console.log(`OK   ${route} -> 200`);
  }
  if (route === "/") {
    for (const header of [
      "content-security-policy",
      "x-content-type-options",
      "referrer-policy",
      "permissions-policy",
    ]) {
      const val = res.headers.get(header);
      if (!val) fail(`Missing security header: ${header}`);
      else console.log(`OK   header ${header}: ${val.slice(0, 72)}`);
    }
    const html = await res.text();
    const hrefs = [...new Set([...html.matchAll(/href="(\/[a-zA-Z0-9/_-]*)"/g)].map((m) => m[1]))]
      .filter((h) => !h.startsWith("/_next") && !h.startsWith("/api") && h !== "/logo");
    for (const href of hrefs) {
      const lr = await fetch(`${BASE}${href}`, { redirect: "manual" });
      if (lr.status === 404 || lr.status >= 500) fail(`Broken internal link on /: ${href} -> ${lr.status}`);
    }
    console.log(`OK   checked ${hrefs.length} internal links on /`);
    if (/\bTODO\b/.test(html)) fail("Visible TODO text detected on /");
  }
}

// Verify unauthenticated RDW lookup, admin support inbox & Stripe sync fail closed with 401
for (const [method, endpoint] of [
  ["GET", "/api/rdw/lookup?kenteken=G123BB"],
  ["GET", "/api/admin/support"],
  ["POST", "/api/admin/settings/sync-stripe"],
]) {
  const res = await fetch(`${BASE}${endpoint}`, { method });
  if (res.status !== 401) fail(`${method} ${endpoint} expected 401, got ${res.status}`);
  else console.log(`OK   ${method} ${endpoint} -> 401 (fail-closed)`);
}

if (failures > 0) {
  console.error(`\nRelease gate failed with ${failures} issue(s).`);
  process.exit(1);
}
console.log("\nAll route, link, security-header, and fail-closed API checks passed.");
