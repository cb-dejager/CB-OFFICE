import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { getResolvedSettings, isProviderRecentlyVerified } from "@/lib/system-settings";
import {
  isProduction,
  ProviderNotConfiguredError,
} from "@/lib/provider-errors";
import { brandEmailHtml } from "@/lib/email-brand";
import { buildOrderConfirmationMessage } from "@/lib/order-confirmation-email";
import {
  buildCampaignEmail,
  buildMarketingConfirmationEmail,
  buildShipmentStatusEmail,
  buildShipmentStatusUpdateEmail,
  buildTipsEmail,
  buildWelcomeEmail,
  type CommunicationEmailKind,
  type CommunicationEmailMessage,
  type EmailLocale,
  type MarketingTopic,
} from "@/lib/communication-email";
import type { ShippingMethod } from "@/lib/types";

/**
 * Server-only SMTP helper for email delivery of a generated print PDF.
 * Never logs recipient addresses together with document contents.
 * Resolves credentials from database settings before falling back to process.env.
 */

export const MAX_PDF_BYTES = 8 * 1024 * 1024;

export async function isSmtpConfigured(): Promise<boolean> {
  const s = await getResolvedSettings();
  return Boolean(s.smtpHost && s.mailFrom);
}

/** Validates a base64 PDF payload and returns the bytes. */
export function decodePdf(base64: string): Buffer | null {
  let pdf: Buffer;
  try {
    pdf = Buffer.from(base64, "base64");
  } catch {
    return null;
  }
  if (pdf.length === 0 || pdf.length > MAX_PDF_BYTES) return null;
  if (pdf.subarray(0, 5).toString() !== "%PDF-") return null;
  return pdf;
}

export interface SendPdfInput {
  to: string;
  subject: string;
  text: string;
  pdf: Buffer;
  filename: string;
  senderName?: string;
  locale?: "nl" | "de";
}

/**
 * Delivers the PDF via SMTP. Without SMTP configuration (local development,
 * preview, demo) it returns { demo: true } so the product stays fully usable
 * and testable — the free tool simply never pretends to have delivered mail.
 */
export async function sendPdfEmail(
  input: SendPdfInput,
): Promise<{ demo: boolean }> {
  const s = await getResolvedSettings();

  if (!s.smtpHost || !s.mailFrom) {
    if (isProduction()) throw new ProviderNotConfiguredError("smtp");
    console.info(
      `[email] demo mode (no SMTP configured): ${input.pdf.length} bytes, not delivered`,
    );
    return { demo: true };
  }

  if (isProduction() && !isProviderRecentlyVerified(s.smtpVerifiedAt))
    throw new ProviderNotConfiguredError("smtp");

  const transporter = nodemailer.createTransport({
    host: s.smtpHost,
    port: s.smtpPort,
    secure: s.smtpSecure,
    auth:
      s.smtpUser && s.smtpPass
        ? { user: s.smtpUser, pass: s.smtpPass }
        : undefined,
  });

  const locale = input.locale === "de" ? "de" : "nl";
  const senderName = input.senderName?.replace(/[\r\n\p{Cc}]+/gu, " ").trim();
  // The salutation greets by first name — the same name the dashboard uses.
  const senderFirst = senderName?.split(/\s+/).filter(Boolean)[0] ?? "";
  const signoff = senderFirst
    ? locale === "de"
      ? `Mit freundlichen Grüßen\n${senderFirst}`
      : `Met vriendelijke groet,\n${senderFirst}`
    : "";
  const serviceNote = locale === "de" ? "Automatisch mit PostAI versendet." : "Automatisch verzonden via PostAI.";
  const text = [input.text.trim(), signoff, `—\n${serviceNote}`].filter(Boolean).join("\n\n");

  const html = brandEmailHtml({
    title: input.subject,
    paragraphs: [...input.text.trim().split(/\n{2,}/), signoff].filter(Boolean),
    note: serviceNote,
  });

  await transporter.sendMail({
    from: s.mailFrom,
    to: input.to,
    subject: input.subject,
    text,
    html,
    attachments: [
      {
        filename: input.filename,
        content: input.pdf,
        contentType: "application/pdf",
      },
    ],
  });

  return { demo: false };
}

/** Sends a templated account or shipment message; caller owns retries/idempotency. */
export async function sendCommunicationEmail(input: {
  kind: CommunicationEmailKind;
  eventKey: string;
  to: string;
  locale: EmailLocale;
  name?: string | null;
  orderId?: string;
  trackingCode?: string | null;
  statusLabel?: string | null;
  orderTitle?: string | null;
  confirmationUrl?: string;
  topics?: MarketingTopic[];
  unsubscribeUrl?: string;
  campaignTitle?: string;
  campaignParagraphs?: string[];
}): Promise<{ demo: boolean }> {
  const settings = await getResolvedSettings();
  if (!settings.smtpHost || !settings.mailFrom) {
    if (isProduction()) throw new ProviderNotConfiguredError("smtp");
    console.info(`[email] demo mode (no SMTP configured): ${input.kind} email not delivered`);
    return { demo: true };
  }
  if (isProduction() && !isProviderRecentlyVerified(settings.smtpVerifiedAt))
    throw new ProviderNotConfiguredError("smtp");

  let message: CommunicationEmailMessage;
  switch (input.kind) {
    case "welcome":
      message = buildWelcomeEmail({ locale: input.locale, name: input.name });
      break;
    case "shipment_sent":
      if (!input.orderId) throw new Error("communication_email_payload_invalid");
      message = buildShipmentStatusEmail({ locale: input.locale, orderId: input.orderId, trackingCode: input.trackingCode });
      break;
    case "shipment_status":
      if (!input.orderId) throw new Error("communication_email_payload_invalid");
      message = buildShipmentStatusUpdateEmail({
        locale: input.locale,
        orderId: input.orderId,
        trackingCode: input.trackingCode,
        statusLabel: input.statusLabel,
        orderTitle: input.orderTitle,
      });
      break;
    case "marketing_confirmation":
      if (!input.confirmationUrl || !input.topics?.length) throw new Error("communication_email_payload_invalid");
      message = buildMarketingConfirmationEmail({ locale: input.locale, confirmationUrl: input.confirmationUrl, topics: input.topics });
      break;
    case "tips":
      if (!input.unsubscribeUrl) throw new Error("communication_email_payload_invalid");
      message = buildTipsEmail({ locale: input.locale, unsubscribeUrl: input.unsubscribeUrl });
      break;
    case "campaign":
      if (!input.campaignTitle || !input.campaignParagraphs?.length || !input.unsubscribeUrl) throw new Error("communication_email_payload_invalid");
      message = buildCampaignEmail({ locale: input.locale, title: input.campaignTitle, paragraphs: input.campaignParagraphs, unsubscribeUrl: input.unsubscribeUrl });
      break;
  }

  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    auth: settings.smtpUser && settings.smtpPass
      ? { user: settings.smtpUser, pass: settings.smtpPass }
      : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  const messageKey = createHash("sha256").update(input.eventKey).digest("hex").slice(0, 32);
  await transporter.sendMail({
    from: settings.mailFrom,
    to: input.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    messageId: `<postai-${input.kind}-${messageKey}@postai.app>`,
  });
  return { demo: false };
}

/** Sends a payment confirmation without including letter contents or addresses. */
export async function sendOrderConfirmationEmail(input: {
  to: string;
  orderId: string;
  amountCents: number;
  shippingMethod: ShippingMethod;
  locale: "nl" | "de";
}): Promise<{ demo: boolean }> {
  const settings = await getResolvedSettings();
  if (!settings.smtpHost || !settings.mailFrom) {
    if (isProduction()) throw new ProviderNotConfiguredError("smtp");
    console.info("[email] demo mode (no SMTP configured): order confirmation not delivered");
    return { demo: true };
  }
  if (isProduction() && !isProviderRecentlyVerified(settings.smtpVerifiedAt))
    throw new ProviderNotConfiguredError("smtp");

  const message = buildOrderConfirmationMessage(input);
  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    auth: settings.smtpUser && settings.smtpPass
      ? { user: settings.smtpUser, pass: settings.smtpPass }
      : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  await transporter.sendMail({
    from: settings.mailFrom,
    to: input.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    // Stable per-order Message-ID helps mailbox clients recognize any recovery retry.
    messageId: `<postai-order-confirmation-${input.orderId}@postai.app>`,
  });
  return { demo: false };
}
