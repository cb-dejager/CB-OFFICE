import { brandEmailHtml } from "@/lib/email-brand";
import { formatMoney } from "@/lib/pricing";
import type { ShippingMethod } from "@/lib/types";

export interface OrderConfirmationMessageInput {
  orderId: string;
  amountCents: number;
  shippingMethod: ShippingMethod;
  locale: "nl" | "de";
}

export interface OrderConfirmationMessage {
  subject: string;
  text: string;
  html: string;
}

/** Builds a low-disclosure, bilingual payment confirmation for a paid letter order. */
export function buildOrderConfirmationMessage(
  input: OrderConfirmationMessageInput,
): OrderConfirmationMessage {
  const reference = input.orderId.slice(0, 8).toUpperCase();
  const amount = formatMoney(input.amountCents, input.locale);
  const shipping = input.locale === "de"
    ? input.shippingMethod === "registered" ? "Einschreiben" : "Standardbrief"
    : input.shippingMethod === "registered" ? "Aangetekende brief" : "Standaardbrief";
  const title = input.locale === "de"
    ? "Zahlung für Ihre Briefbestellung erhalten"
    : "Betaling voor je briefbestelling ontvangen";
  const paragraphs = input.locale === "de"
    ? [
        "Wir haben Ihre Zahlung erhalten und Ihre Briefbestellung bestätigt.",
        `Bestellnummer: #${reference}`,
        `Versandart: ${shipping}`,
        `Bezahlt: ${amount}`,
        "Bitte bewahren Sie diese E-Mail als Zahlungsbestätigung auf.",
      ]
    : [
        "We hebben je betaling ontvangen en je briefbestelling bevestigd.",
        `Bestelnummer: #${reference}`,
        `Verzendmethode: ${shipping}`,
        `Totaal betaald: ${amount}`,
        "Bewaar deze e-mail als betalingsbevestiging.",
      ];
  const note = input.locale === "de"
    ? "Automatisch von PostAI versendet."
    : "Automatisch verzonden door PostAI.";

  return {
    subject: `PostAI — ${title}`,
    text: [title, ...paragraphs, note].join("\n\n"),
    html: brandEmailHtml({ title, paragraphs, note, locale: input.locale }),
  };
}
