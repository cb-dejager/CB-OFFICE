import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildOrderConfirmationMessage } from "../src/lib/order-confirmation-email";
import {
  orderConfirmationRetryDelayMs,
  resolveOrderConfirmationRecipient,
} from "../src/lib/order-confirmation-utils";

describe("branded order-confirmation email", () => {
  it("builds a Dutch payment confirmation with the safe order summary", () => {
    const message = buildOrderConfirmationMessage({
      orderId: "12345678-abcd-4000-8000-123456789abc",
      amountCents: 495,
      shippingMethod: "standard",
      locale: "nl",
    });

    assert.match(message.subject, /PostAI/);
    assert.match(message.text, /Betaling voor je briefbestelling ontvangen/);
    assert.match(message.text, /#12345678/);
    assert.match(message.text, /Standaardbrief/);
    assert.match(message.text, /4,95/);
    assert.match(message.html, /<html lang="nl">/);
    assert.match(message.html, /CollaBrains&nbsp;PostAI/);
    assert.match(message.html, /support@collabrains\.nl/);
    assert.match(message.html, /\/impressum/);
    assert.match(message.html, /\/widerrufsrecht/);
    assert.match(message.text, /Volgende ophaling:/);
  });

  it("localizes German confirmations and registered shipping", () => {
    const message = buildOrderConfirmationMessage({
      orderId: "abcdef01-2345-4000-8000-123456789abc",
      amountCents: 1195,
      shippingMethod: "registered",
      locale: "de",
    });

    assert.match(message.subject, /Zahlung für Ihre Briefbestellung erhalten/);
    assert.match(message.text, /Einschreiben/);
    assert.match(message.text, /11,95/);
    assert.match(message.html, /<html lang="de">/);
    assert.match(message.text, /Nächste Abholung:/);
  });
});

describe("order-confirmation recipient selection", () => {
  it("uses the signed-in account email, not a letter sender email", () => {
    assert.equal(resolveOrderConfirmationRecipient({
      userId: "user-1",
      guestSessionId: null,
      accountEmail: " purchaser@example.invalid ",
      guestSenderEmail: "letter-sender@example.invalid",
    }), "purchaser@example.invalid");
  });

  it("uses the validated sender email for a guest order", () => {
    assert.equal(resolveOrderConfirmationRecipient({
      userId: null,
      guestSessionId: "guest-1",
      guestSenderEmail: " guest@example.invalid ",
    }), "guest@example.invalid");
  });

  it("does not invent a recipient when the order has no owner email", () => {
    assert.equal(resolveOrderConfirmationRecipient({
      userId: null,
      guestSessionId: "guest-1",
    }), null);
  });
});

describe("order-confirmation retry backoff", () => {
  it("starts at one minute and doubles until capped at six hours", () => {
    assert.equal(orderConfirmationRetryDelayMs(1), 60_000);
    assert.equal(orderConfirmationRetryDelayMs(2), 120_000);
    assert.equal(orderConfirmationRetryDelayMs(4), 8 * 60_000);
    assert.equal(orderConfirmationRetryDelayMs(10), 6 * 60 * 60_000);
    assert.equal(orderConfirmationRetryDelayMs(100), 6 * 60 * 60_000);
    assert.equal(orderConfirmationRetryDelayMs(0), 60_000);
  });
});
