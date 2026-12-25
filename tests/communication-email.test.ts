import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCampaignEmail,
  buildMarketingConfirmationEmail,
  buildShipmentStatusEmail,
  buildTipsEmail,
  buildWelcomeEmail,
  isDeliverableEmail,
} from "../src/lib/communication-email";

function withAppUrl<T>(value: string | undefined, run: () => T): T {
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  if (value === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = value;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous;
  }
}

describe("communication email recipient guard", () => {
  it("accepts normal addresses and excludes demo, placeholder and malformed values", () => {
    assert.equal(isDeliverableEmail(" person@example.com "), true);
    assert.equal(isDeliverableEmail("demo@postai.app"), false);
    assert.equal(isDeliverableEmail("social-123@social-login.invalid"), false);
    assert.equal(isDeliverableEmail("not-an-email"), false);
    assert.equal(isDeliverableEmail(null), false);
  });
});

describe("account welcome message", () => {
  it("builds a bilingual, one-time service email with a safe name and app link", () => {
    const message = withAppUrl("https://postai.example.test", () => buildWelcomeEmail({
      locale: "nl",
      name: "<Jan> Jansen",
    }));

    assert.match(message.subject, /Welkom bij PostAI/);
    assert.match(message.text, /Hoi <Jan>/);
    assert.match(message.text, /https:\/\/postai\.example\.test\/start/);
    assert.match(message.html, /&lt;Jan&gt;/);
    assert.doesNotMatch(message.html, /<Jan>/);
    assert.match(message.html, /href="https:\/\/postai\.example\.test\/start"/);
    assert.match(message.text, /geen nieuwsbrief/);
    assert.match(message.html, /<html lang="nl">/);
  });

  it("omits a broken action when no public app URL is configured", () => {
    const message = withAppUrl(undefined, () => buildWelcomeEmail({ locale: "de" }));
    assert.match(message.subject, /Willkommen bei PostAI/);
    assert.match(message.text, /Guten Tag,/);
    assert.doesNotMatch(message.html, /<a href=/);
    assert.match(message.html, /<html lang="de">/);
  });
});

describe("optional marketing messages", () => {
  it("sends a confirmation link with the selected topics and no marketing before opt-in", () => {
    const message = buildMarketingConfirmationEmail({
      locale: "nl",
      confirmationUrl: "https://postai.example.test/email/confirm?token=signed",
      topics: ["tips", "campaign"],
    });
    assert.match(message.subject, /Bevestig je e-mailkeuze/);
    assert.match(message.text, /praktische tips en productnieuws en aanbiedingen/);
    assert.match(message.text, /Zonder bevestiging ontvang je geen marketingmails/);
    assert.match(message.html, /href="https:\/\/postai\.example\.test\/email\/confirm\?token=signed"/);
  });

  it("adds a topic-specific unsubscribe link to tips and campaign mail", () => {
    const tips = buildTipsEmail({ locale: "de", unsubscribeUrl: "https://postai.example.test/email/unsubscribe?topic=tips&token=signed" });
    const campaign = buildCampaignEmail({
      locale: "nl",
      title: "Productnieuws",
      paragraphs: ["Een korte update."],
      unsubscribeUrl: "https://postai.example.test/email/unsubscribe?topic=campaign&token=signed",
    });
    assert.match(tips.subject, /Drei kleine Tipps/);
    assert.match(tips.text, /Keine Tipps mehr erhalten/);
    assert.match(tips.html, /topic=tips&amp;token=signed/);
    assert.match(campaign.text, /Productnieuws/);
    assert.match(campaign.text, /Afmelden voor marketingmails/);
    assert.match(campaign.html, /topic=campaign&amp;token=signed/);
  });

  it("escapes campaign copy and strips header control characters", () => {
    const message = buildCampaignEmail({
      locale: "de",
      title: "Neu\r\n<script>Test</script>",
      paragraphs: ["<img src=x onerror=alert(1)>", "Zweite Zeile"],
      unsubscribeUrl: "https://postai.example.test/unsubscribe",
    });
    assert.doesNotMatch(message.subject, /\r|\n/);
    assert.match(message.html, /&lt;script&gt;Test&lt;\/script&gt;/);
    assert.match(message.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(message.html, /<script>|<img src=x/);
  });
});

describe("shipment status message", () => {
  it("reports only the sent state and supplied tracking code in Dutch and German", () => {
    const nl = buildShipmentStatusEmail({
      locale: "nl",
      orderId: "12345678-abcd-4000-8000-123456789abc",
      trackingCode: "RR123456789NL",
    });
    const de = buildShipmentStatusEmail({
      locale: "de",
      orderId: "abcdef01-2345-4000-8000-123456789abc",
    });

    assert.match(nl.text, /#12345678/);
    assert.match(nl.text, /RR123456789NL/);
    assert.match(nl.text, /als verzonden gemarkeerd/);
    assert.match(nl.text, /actuele status.*vervoerder/);
    assert.doesNotMatch(nl.text, /afgeleverd/i);
    assert.match(de.text, /#ABCDEF01/);
    assert.match(de.text, /keine Sendungsnummer verfügbar/);
    assert.match(de.html, /<html lang="de">/);
    assert.match(de.html, /\/impressum/);
    assert.match(nl.html, /support@collabrains\.nl/);
  });

  it("strips control characters and escapes tracking text before HTML output", () => {
    const message = buildShipmentStatusEmail({
      locale: "nl",
      orderId: "12345678-abcd-4000-8000-123456789abc",
      trackingCode: "RR12\r\n<script>alert(1)</script>",
    });
    assert.doesNotMatch(message.text, /\r|\n<script>/);
    assert.match(message.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(message.html, /<script>/);
  });
});
