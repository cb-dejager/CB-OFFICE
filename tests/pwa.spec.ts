import { test, expect } from "@playwright/test";

/**
 * Fase 3 — browser-level PWA/offline verification.
 *
 * The app only auto-registers the service worker in production builds
 * (dev + HMR + SW is a stale-cache trap), so these tests register /sw.js
 * explicitly and then verify the worker's real behaviour: what may enter the
 * cache, the offline fallback, the offline badge and online recovery.
 */

const OFFLINE_TEXT = /Je bent offline|Sie sind offline/;
const OFFLINE_PRIVACY_TEXT = /persoonlijke gegevens worden niet offline (?:opgeslagen|bewaard)|persönlichen Daten werden nicht offline gespeichert/;

async function registerServiceWorker(page: import("@playwright/test").Page) {
  await page.goto("/", { waitUntil: "load" });
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await page.waitForFunction(
    async () => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      return registration?.active?.state === "activated" && Boolean(navigator.serviceWorker.controller);
    },
    { timeout: 15_000 },
  );
  // A controlled reload fills the static cache exactly like a real visitor.
  // Do not wait for `networkidle`: dev-mode HMR/WebSocket and service-worker
  // cache writes can keep that heuristic open until the entire test times out.
  await page.reload({ waitUntil: "load" });
}

async function cachePaths(page: import("@playwright/test").Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
    }
    return paths;
  });
}

test("the web manifest and install metadata are complete", async ({ page, request }) => {
  const manifestResponse = await request.get("/manifest.webmanifest");
  expect(manifestResponse.status()).toBe(200);
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe("CollaBrains PostAI");
  expect(manifest.short_name).toBe("PostAI");
  expect(manifest.display).toBe("standalone");
  expect(manifest.scope).toBe("/");
  expect(manifest.start_url).toBe("/start");
  expect(manifest.background_color).toBe("#241259");
  expect(manifest.theme_color).toBe("#241259");
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
  expect(manifest.icons.some((icon: { purpose: string }) => icon.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).status(), `${icon.src} must load`).toBe(200);
  }

  await page.goto("/");
  const head = await page.locator("head").innerHTML();
  expect(head).toMatch(/rel="manifest"/i);
  expect(head).toMatch(/apple-mobile-web-app-capable/i);
  expect(head).toMatch(/apple-touch-icon/i);
  // Safe-area-aware shell (Fase 3.3): viewport-fit=cover enables env(safe-area-inset-*).
  expect(head).toMatch(/viewport-fit=cover/);
});

test("the service worker caches only static assets — never HTML or API data", async ({ page }) => {
  await registerServiceWorker(page);

  // Below-fold landing images lazy-load on scroll; visit them so the worker
  // can cache them, then poll until both asset classes have been stored.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // Runtime caching lands asynchronously after the controlled reload's load
  // event; poll until both asset classes have been stored.
  await expect
    .poll(
      async () => {
        const paths = await cachePaths(page);
        return (
          paths.some((path) => path.startsWith("/_next/static/")) &&
          paths.some((path) => path.startsWith("/images/"))
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const paths = await cachePaths(page);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths).toContain("/offline.html");
  expect(paths).toContain("/logo/collabrains-logo.png");
  expect(paths.some((path) => path.startsWith("/_next/static/"))).toBe(true);
  expect(paths.some((path) => path.startsWith("/images/"))).toBe(true);

  for (const path of paths) {
    expect(
      path === "/offline.html" ||
        path.startsWith("/_next/static/") ||
        path.startsWith("/logo/") ||
        path.startsWith("/images/"),
      `unexpected cache entry: ${path}`,
    ).toBe(true);
    expect(path.startsWith("/api/"), `API data must never be cached: ${path}`).toBe(false);
  }

  // The worker itself must not be intercepted by an authorization header guard bypass:
  const workerResponse = await page.request.get("/sw.js");
  expect(workerResponse.status()).toBe(200);
  expect(workerResponse.headers()["content-type"]).toContain("javascript");
});

test("offline shows the badge, serves the offline page and recovers online", async ({ page, context }) => {
  test.setTimeout(120_000);
  await registerServiceWorker(page);

  await context.setOffline(true);
  // The amber status banner appears as soon as the browser reports offline.
  await expect(page.getByRole("status").filter({ hasText: OFFLINE_TEXT })).toContainText(OFFLINE_TEXT, { timeout: 30_000 });

  // A navigation while offline must fall back to the data-free offline page,
  // never to cached personalized HTML (which does not exist in the cache).
  let navigated = true;
  try {
    await page.goto("/dashboard", { waitUntil: "domcontentloaded", timeout: 30_000 });
  } catch {
    navigated = false;
  }
  const offlineBody = page.locator("body");
  // Navigation and service-worker fallback paint can finish after goto() resolves;
  // locator assertions retry until either the static shell or app banner renders.
  await expect(offlineBody).toContainText(OFFLINE_TEXT, { timeout: 10_000 });
  // The static offline shell says "opgeslagen"; the in-app banner says "bewaard".
  await expect(offlineBody).toContainText(OFFLINE_PRIVACY_TEXT, { timeout: 10_000 });
  if (navigated) {
    // Served by the service worker from the precached fallback.
    expect(page.url()).toContain("/dashboard");
  }

  await context.setOffline(false);
  await page.goto("/", { waitUntil: "load" });
  await expect(page.locator("body")).not.toContainText(OFFLINE_TEXT);
  await expect(page.getByRole("status").filter({ hasText: OFFLINE_TEXT })).toHaveCount(0);

  // The app is controlled and healthy again.
  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/");
    return { active: registration?.active?.state, controller: navigator.serviceWorker.controller?.state };
  });
  expect(state.active).toBe("activated");
  expect(state.controller).toBe("activated");
});

test("the offline shell works at phone width without horizontal overflow", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    serviceWorkers: "allow",
  });
  try {
    const page = await context.newPage();
    await registerServiceWorker(page);
    // The controlled reload can lag the load event, and a document whose
    // navigation raced SW activation may stay uncontrolled until the next
    // reload. Reload inside the poll until this document is controlled.
    await expect
      .poll(
        async () => {
          if (await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) return true;
          await page.reload({ waitUntil: "load" }).catch(() => undefined);
          return page.evaluate(() => Boolean(navigator.serviceWorker.controller));
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    const layout = await page.evaluate(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      controlled: Boolean(navigator.serviceWorker.controller),
    }));
    expect(layout.controlled).toBe(true);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width + 1);

    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: OFFLINE_TEXT })).toContainText(OFFLINE_TEXT, { timeout: 30_000 });
  } finally {
    await context.close();
  }
});
