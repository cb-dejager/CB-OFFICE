import { test, expect } from "@playwright/test";

/**
 * TEMPORARY diagnostic (remove after round 4): dumps compact DOM evidence for
 * the signed-in /bestellen h1, the /gratis + generator address editors, and the
 * landing h1 into the failure annotation — the only CI channel readable here.
 * Named zz-* so it runs last, capturing the suite-end server state.
 */
test("diag: bestellen, editors and landing DOM", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("PE:" + e.message.slice(0, 110)));
  page.on("console", (m) => { if (m.type() === "error") errors.push("CE:" + m.text().slice(0, 110)); });
  page.on("requestfailed", (r) => errors.push("RF:" + r.method() + " " + r.url().slice(0, 70) + " " + (r.failure()?.errorText ?? "")));
  page.on("response", (r) => { if (r.status() >= 400) errors.push("RS:" + r.status() + " " + r.request().method() + " " + r.url().slice(0, 70)); });

  async function headingDump() {
    return page.evaluate(() => ({
      url: location.href,
      lang: document.documentElement.lang,
      h1s: Array.from(document.querySelectorAll("h1")).map((h) => h.textContent?.trim().slice(0, 60)),
      bodyStart: document.body.innerText.replace(/\s+/g, " ").slice(0, 420),
    })).catch((e) => ({ error: String(e).slice(0, 150) }));
  }

  async function editorProbe(editSel: string, inputSel: string, sampleSeconds: number) {
    const edit = page.locator(editSel);
    let hydrated = false;
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      const cnt = await edit.count().catch(() => 0);
      if (cnt > 0) {
        hydrated = await edit.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))).catch(() => false);
        if (hydrated) break;
      }
      await page.waitForTimeout(500);
    }
    if (hydrated) {
      await edit.evaluate((el) => { (el as HTMLElement & { __diagMark?: number }).__diagMark = 42; }).catch(() => undefined);
      await edit.click({ timeout: 15_000 }).catch((e) => errors.push("CLICK:" + editSel + " " + String(e).slice(0, 120)));
    }
    const samples: string[] = [];
    for (let i = 0; i < sampleSeconds; i++) {
      const editCount = await edit.count().catch(() => -1);
      const same = editCount > 0
        ? await edit.evaluate((el) => (el as HTMLElement & { __diagMark?: number }).__diagMark === 42).catch(() => "detached")
        : "absent";
      const input = await page.locator(inputSel).count().catch(() => -1);
      samples.push(`t${i}:in=${input},edit=${editCount},same=${same}`);
      await page.waitForTimeout(1000);
    }
    return { hydrated, samples };
  }

  const out: Record<string, unknown> = {};
  const scen = async (name: string, fn: () => Promise<unknown>) => {
    try { out[name] = await fn(); } catch (e) { out[name] = { error: String(e).slice(0, 180) }; }
  };

  const login = await page.request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } });
  out.loginStatus = login.status();

  await scen("a", async () => {
    await page.goto("/bestellen");
    await page.waitForTimeout(8_000);
    return headingDump();
  });

  await scen("d", async () => {
    await page.goto("/generator?mode=form");
    await page.getByRole("tab", { name: "Formulier invullen" }).click({ timeout: 20_000 }).catch(() => undefined);
    await page.getByRole("button", { name: "Autoschade melden" }).click({ timeout: 20_000 }).catch(() => undefined);
    await page.getByRole("button", { name: "Terug", exact: true }).click({ timeout: 15_000 }).catch(() => undefined);
    await page.getByRole("button", { name: "Volgende: resultaat controleren", exact: true }).click({ timeout: 15_000 }).catch(() => undefined);
    return editorProbe("#form-recipient-edit", "#form-recipient-input", 6);
  });

  await scen("b", async () => {
    await page.goto("/gratis");
    return editorProbe("#guest-sender-edit", "#guest-sender-input", 8);
  });

  await scen("c", async () => {
    await page.goto("/");
    await page.waitForTimeout(3000);
    return headingDump();
  });

  out.errors = errors.slice(0, 12);
  throw new Error("DIAGROUND4 " + JSON.stringify(out).slice(0, 3800));
});
