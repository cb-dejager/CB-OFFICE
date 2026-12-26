import { brandEmailHtml } from "@/lib/email-brand";
import { COMPANY_LEGAL } from "@/config/company";
import { getNextPickupMoment } from "@/lib/postal/pickup";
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
  const pickup = getNextPickupMoment();
  const paragraphs = input.locale === "de"
    ? [
        "Wir haben Ihre Zahlung erhalten und Ihre Briefbestellung bestätigt.",
        `Bestellnummer: #${reference}`,
        `Versandart: ${shipping}`,
        `Bezahlt: ${amount}`,
        `${pickup.label.de} – Zustellung innerhalb Deutschlands per Deutsche Post / DHL.`,
        `Fragen? Antworten Sie direkt an ${COMPANY_LEGAL.supportEmail} (${COMPANY_LEGAL.responseSla.de}).`,
      ]
    : [
        "We hebben je betaling ontvangen en je briefbestelling bevestigd.",
        `Bestelnummer: #${reference}`,
        `Verzendmethode: ${shipping}`,
        `Totaal betaald: ${amount}`,
        `${pickup.label.nl} — bezorging binnen Duitsland via Deutsche Post / DHL.`,
        `Vragen? Mail naar ${COMPANY_LEGAL.supportEmail} (${COMPANY_LEGAL.responseSla.nl}).`,
      ];
  const note = input.locale === "de"
    ? "Automatisch von PostAI versendet."
    : "Automatisch verzonden door PostAI.";

  return {
    subject: `PostAI — ${title}`,
    text: [title, ...paragraphs, note].join("\n\n"),
    html: brandEmailHtml({
      title,
      paragraphs,
      note,
      locale: input.locale,
      action: {
        label: input.locale === "de" ? "Bestellstatus ansehen" : "Bekijk bestelstatus",
        href: `${COMPANY_LEGAL.domain}/bestellingen`,
      },
      includeLegalFooter: true,
    }),
  };
}
