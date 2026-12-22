import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createMarketingEmailToken } from "../src/lib/marketing-email-tokens";

test("parallel topic unsubscribes are preserved and stale forms cannot restore consent", async ({ page }) => {
  const email = `email-preferences-${randomUUID()}@example.invalid`;
  const registration = await page.request.post("/api/auth/register", {
    data: { name: "Preference Test", email, password: randomUUID() },
  });
  expect(registration.status()).toBe(201);
  const { user } = await registration.json();
  const origin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").origin;
  const headers = { origin };

  const initialResponse = await page.request.get("/api/account/email-preferences");
  expect(initialResponse.status()).toBe(200);
  const initial = await initialResponse.json();
  const optIn = await page.request.patch("/api/account/email-preferences", {
    headers,
    data: {
      ...initial,
      tipsEmailsEnabled: true,
      campaignEmailsEnabled: true,
    },
  });
  expect(optIn.status()).toBe(200);
  const optedIn = await optIn.json();
  expect(optedIn.marketingPreferencesRevision).toBe(initial.marketingPreferencesRevision + 1);

  const tokens = ["tips", "campaign"].map((topic) => ({
    topic,
    token: createMarketingEmailToken({
      audience: "user",
      id: user.id,
      action: "unsubscribe",
      topic: topic as "tips" | "campaign",
    }),
  }));
  expect(tokens.every(({ token }) => Boolean(token))).toBe(true);
  const results = await Promise.all(tokens.map(({ topic, token }) => page.request.post("/api/marketing/unsubscribe", {
    headers,
    data: { topic, token },
  })));
  expect(results.map((result) => result.status()).sort()).toEqual([200, 200]);

  const afterUnsubscribeResponse = await page.request.get("/api/account/email-preferences");
  expect(afterUnsubscribeResponse.status()).toBe(200);
  const afterUnsubscribe = await afterUnsubscribeResponse.json();
  expect(afterUnsubscribe.tipsEmailsEnabled).toBe(false);
  expect(afterUnsubscribe.campaignEmailsEnabled).toBe(false);
  expect(afterUnsubscribe.marketingPreferencesRevision).toBe(optedIn.marketingPreferencesRevision + 2);

  const staleSave = await page.request.patch("/api/account/email-preferences", {
    headers,
    data: {
      ...optedIn,
      tipsEmailsEnabled: true,
      campaignEmailsEnabled: true,
    },
  });
  expect(staleSave.status()).toBe(409);
  const finalResponse = await page.request.get("/api/account/email-preferences");
  const final = await finalResponse.json();
  expect(final.tipsEmailsEnabled).toBe(false);
  expect(final.campaignEmailsEnabled).toBe(false);
  expect(final.marketingPreferencesRevision).toBe(afterUnsubscribe.marketingPreferencesRevision);
});
