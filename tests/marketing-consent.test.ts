import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createMarketingEmailToken,
  verifyMarketingEmailToken,
} from "../src/lib/marketing-email-tokens";
import {
  adminMarketingCampaignSchema,
  emailLeadSubscribeSchema,
  emailPreferencesSchema,
  marketingUnsubscribeSchema,
} from "../src/lib/validation";

const leadId = "18ef81d4-7139-4f92-bc33-cd98af567101";
const requestKey = "c19191ec-9ce8-46b4-aefa-6d1305014eef";
const testKey = "a5".repeat(32);

function withSigningKey<T>(key: string | undefined, run: () => T): T {
  const previous = process.env.POSTAI_SETTINGS_ENCRYPTION_KEY;
  if (key === undefined) delete process.env.POSTAI_SETTINGS_ENCRYPTION_KEY;
  else process.env.POSTAI_SETTINGS_ENCRYPTION_KEY = key;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.POSTAI_SETTINGS_ENCRYPTION_KEY;
    else process.env.POSTAI_SETTINGS_ENCRYPTION_KEY = previous;
  }
}

describe("scoped marketing action tokens", () => {
  it("verifies the exact audience, action, topic and confirmation revision", () => {
    withSigningKey(testKey, () => {
      const token = createMarketingEmailToken({
        audience: "lead",
        id: leadId,
        action: "confirm",
        version: 12,
      });
      assert.ok(token);
      assert.deepEqual(verifyMarketingEmailToken(token, { audience: "lead", action: "confirm" }), {
        id: leadId,
        version: 12,
      });
      assert.equal(verifyMarketingEmailToken(token, { audience: "user", action: "confirm" }), null);
      assert.equal(verifyMarketingEmailToken(token, { audience: "lead", action: "unsubscribe" }), null);
      assert.equal(verifyMarketingEmailToken(token, { audience: "lead", action: "confirm", version: 11 }), null);
    });
  });

  it("scopes unsubscribe links to one topic and needs the configured encryption key", () => {
    withSigningKey(testKey, () => {
      const token = createMarketingEmailToken({
        audience: "user",
        id: leadId,
        action: "unsubscribe",
        topic: "tips",
      });
      assert.ok(token);
      assert.deepEqual(verifyMarketingEmailToken(token, {
        audience: "user",
        action: "unsubscribe",
        topic: "tips",
        version: 0,
      }), { id: leadId, version: 0 });
      assert.equal(verifyMarketingEmailToken(token, {
        audience: "user",
        action: "unsubscribe",
        topic: "campaign",
        version: 0,
      }), null);
    });
    withSigningKey(undefined, () => {
      assert.equal(createMarketingEmailToken({ audience: "lead", id: leadId, action: "confirm" }), null);
    });
  });

  it("rejects malformed, modified, oversized, and non-UUID tokens", () => {
    withSigningKey(testKey, () => {
      const token = createMarketingEmailToken({ audience: "lead", id: leadId, action: "confirm", version: 3 });
      assert.ok(token);
      const [id, version, mac] = token.split(".");
      const altered = `${id}.${version}.${mac?.[0] === "A" ? "B" : "A"}${mac?.slice(1) ?? ""}`;
      assert.equal(verifyMarketingEmailToken(altered, { audience: "lead", action: "confirm" }), null);
      assert.equal(verifyMarketingEmailToken("x".repeat(141), { audience: "lead", action: "confirm" }), null);
      assert.equal(createMarketingEmailToken({ audience: "lead", id: "not-a-uuid", action: "confirm" }), null);
    });
  });
});

describe("marketing consent request validation", () => {
  it("requires explicit consent and at least one independently selected topic", () => {
    const valid = {
      email: " Person@Example.com ",
      locale: "de",
      source: "landing",
      tipsEmailsEnabled: true,
      campaignEmailsEnabled: false,
      consent: true,
    };
    const parsed = emailLeadSubscribeSchema.safeParse(valid);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.email, "person@example.com");
      assert.equal(parsed.data.locale, "de");
    }
    assert.equal(emailLeadSubscribeSchema.safeParse({ ...valid, consent: false }).success, false);
    assert.equal(emailLeadSubscribeSchema.safeParse({ ...valid, tipsEmailsEnabled: false }).success, false);
    assert.equal(emailLeadSubscribeSchema.safeParse({ ...valid, unrelated: "no" }).success, false);
  });

  it("validates bounded, bilingual admin campaign content and an idempotency key", () => {
    const valid = {
      requestKey,
      titleNl: "PostAI-updates",
      titleDe: "PostAI-Neuigkeiten",
      paragraphsNl: ["Een korte update."],
      paragraphsDe: ["Eine kurze Nachricht."],
    };
    assert.equal(adminMarketingCampaignSchema.safeParse(valid).success, true);
    assert.equal(adminMarketingCampaignSchema.safeParse({ ...valid, requestKey: "bad" }).success, false);
    assert.equal(adminMarketingCampaignSchema.safeParse({ ...valid, paragraphsNl: [] }).success, false);
    assert.equal(adminMarketingCampaignSchema.safeParse({ ...valid, paragraphsDe: ["   "] }).success, false);
    assert.equal(adminMarketingCampaignSchema.safeParse({ ...valid, extra: true }).success, false);
  });

  it("requires a preference revision so stale forms cannot silently restore consent", () => {
    const valid = {
      shipmentStatusEmailsEnabled: true,
      tipsEmailsEnabled: false,
      campaignEmailsEnabled: false,
      marketingPreferencesRevision: 7,
    };
    assert.equal(emailPreferencesSchema.safeParse(valid).success, true);
    assert.equal(emailPreferencesSchema.safeParse({ ...valid, marketingPreferencesRevision: 0 }).success, false);
    assert.equal(emailPreferencesSchema.safeParse({ ...valid, marketingPreferencesRevision: undefined }).success, false);
  });

  it("allows only a category named by the unsubscribe token contract", () => {
    assert.equal(marketingUnsubscribeSchema.safeParse({ token: "signed", topic: "tips" }).success, true);
    assert.equal(marketingUnsubscribeSchema.safeParse({ token: "signed", topic: "shipment" }).success, false);
  });
});
