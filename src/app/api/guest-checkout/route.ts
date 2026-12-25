import { and, eq, isNull, or, sql } from "drizzle-orm";
import Stripe from "stripe";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { guestOrderDrafts, guestOrderSessions, orderDocuments, orders } from "@/db/schema";
import { apiError, appBaseUrl } from "@/lib/api";
import { LOCALE_COOKIE, isLocale } from "@/i18n/messages";
import { rateLimit } from "@/lib/rate-limit";
import { CURRENCY, calculateMailPrice, carrierForCountry, type EnvelopeType, type MailDestination, type PrintMode } from "@/lib/pricing";
import { validateVoucherCode } from "@/lib/vouchers";
import { isProduction } from "@/lib/provider-errors";
import { getResolvedSettings, isProviderRecentlyVerified } from "@/lib/system-settings";
import { applyCheckoutSession, markOrderCancelled, resolveStripe } from "@/lib/payments";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { createHash } from "node:crypto";
import { decryptDocumentBytes, documentReadFailure } from "@/lib/secure-document";
import {
  GUEST_ORDER_TTL_MS,
  decodeGuestDraftData,
  isSameOriginMutation,
  readGuestSession,
  requiredGuestCheckoutData,
  setGuestSessionCookie,
} from "@/lib/guest-checkout";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const checkoutSchema = z.object({
  shippingMethod: z.enum(["standard", "registered"]),
  termsAccepted: z.literal(true),
  envelope: z.enum(["dl_window", "c4_window"]).optional(),
  printMode: z.enum(["bw", "color"]).optional(),
  destination: z.enum(["domestic", "eu"]).optional(),
  voucherCode: z.string().trim().min(1).max(32).optional(),
}).strict();
const TERMS_VERSION = "guest-print-mail-2026-12-16";
const privateHeaders = { "Cache-Control": "private, no-store" };

type PrepareResult =
  | { error: string; status: number }
  | { kind: "complete"; orderId: string }
  | { kind: "pending"; orderId: string; sessionId: string | null; attempt: number; token: string; expiresAt: Date; amountCents: number };

async function stripeLocale(): Promise<"nl" | "de"> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) && value === "de" ? "de" : "nl";
}

function paymentConfigurationReady(secretKey: string | null, webhookSecret: string | null, stripe: Stripe | null, settings: Awaited<ReturnType<typeof getResolvedSettings>>) {
  if (!stripe || !secretKey || !webhookSecret) return false;
  if (!isProduction()) return true; // Test-mode keys are allowed only in non-production.
  return secretKey.startsWith("sk_live_") &&
    isProviderRecentlyVerified(settings.stripeVerifiedAt) &&
    isProviderRecentlyVerified(settings.stripeWebhookVerifiedAt);
}

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const access = await readGuestSession();
  if (!access) return apiError("guest_session_required", 401);
  if (access.session.claimedByUserId) return apiError("guest_session_claimed", 409);
  if (!rateLimit(`guest-checkout:${access.session.id}`, 12, 60 * 60 * 1000).allowed) return apiError("too_many_requests", 429);

  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const input = checkoutSchema.safeParse(body.value);
  if (!input.success) return apiError("invalid_input", 422);

  const [stripe, settings] = await Promise.all([resolveStripe(), getResolvedSettings()]);
  if (!paymentConfigurationReady(settings.stripeSecretKey, settings.stripeWebhookSecret, stripe, settings)) {
    return apiError("payments_not_ready", 503);
  }
  const baseUrl = appBaseUrl(req);
  const locale = await stripeLocale();

  for (let retry = 0; retry < 3; retry++) {
    const prepared = await prepareOrder(access.token, access.session.id, input.data.shippingMethod, {
      envelope: input.data.envelope,
      printMode: input.data.printMode,
      destination: input.data.destination,
      voucherCode: input.data.voucherCode,
    });
    if ("error" in prepared) return apiError(prepared.error, prepared.status);
    if (prepared.kind === "complete") {
      return NextResponse.json({ url: `${baseUrl}/bestellen/bedankt`, alreadyPaid: true }, { headers: privateHeaders });
    }

    const amountCents = prepared.amountCents;
    if (prepared.sessionId) {
      let existing: Stripe.Checkout.Session;
      try { existing = await stripe!.checkout.sessions.retrieve(prepared.sessionId); }
      catch {
        // Never create a replacement Checkout Session if Stripe cannot confirm
        // the state of the old one; that could charge the guest twice.
        return apiError("stripe_session_unknown", 503);
      }
      if (existing.id !== prepared.sessionId || existing.metadata?.orderId !== prepared.orderId || existing.metadata?.guestSessionId !== access.session.id) {
        return apiError("stripe_session_unknown", 503);
      }
      if (existing.payment_status === "paid") {
        await applyCheckoutSession(existing);
        return NextResponse.json({ url: `${baseUrl}/bestellen/bedankt?session_id=${encodeURIComponent(existing.id)}`, alreadyPaid: true }, { headers: privateHeaders });
      }
      if (existing.status === "open" && existing.url) {
        const response = NextResponse.json({ url: existing.url }, { headers: privateHeaders });
        await setGuestSessionCookie(response, req, prepared.token, prepared.expiresAt);
        return response;
      }
      if (existing.status === "expired") {
        await markOrderCancelled(prepared.orderId, existing.id);
        continue;
      }
      // A completed-but-unpaid asynchronous method can still settle later. Keep
      // its order attached to this Session and require an explicit reconciliation.
      return apiError(existing.status === "complete" ? "payment_pending" : "stripe_session_unknown", 409);
    }

    const [order] = await db.select({ id: orders.id, amountCents: orders.amountCents, shippingMethod: orders.shippingMethod, snapshot: orders.snapshot })
      .from(orders).where(and(eq(orders.id, prepared.orderId), eq(orders.guestSessionId, access.session.id))).limit(1);
    if (!order || order.amountCents !== amountCents || order.shippingMethod !== input.data.shippingMethod) return apiError("guest_order_changed", 409);

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe!.checkout.sessions.create({
        mode: "payment",
        locale,
        allowed_payment_method_types: ["ideal", "sepa_debit", "paypal", "card"],
        customer_email: order.snapshot.sender.email,
        client_reference_id: order.id,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: order.amountCents,
            product_data: {
              name: input.data.shippingMethod === "registered" ? "PostAI – Brief als Einschreiben" : "PostAI – Standardbrief",
              description: `${order.snapshot.sourceDocument === "uploaded_pdf" ? "Original-PDF" : "Brief"} · ${order.snapshot.sender.country}`,
            },
          },
        }],
        success_url: `${baseUrl}/bestellen/bedankt?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/bestellen?payment=cancelled`,
        metadata: { orderId: order.id, guestSessionId: access.session.id, kind: "letter", locale },
        payment_intent_data: { metadata: { orderId: order.id, guestSessionId: access.session.id, kind: "letter", locale } },
      }, { idempotencyKey: `postai-guest-order-${order.id}-attempt-${prepared.attempt}` });
    } catch (error) {
      console.error("[guest checkout] Stripe session creation failed", error instanceof Error ? error.name : "unknown");
      return apiError("checkout_failed", 503);
    }
    if (!session.url || !session.id) return apiError("checkout_failed", 503);

    const [stored] = await db.update(orders).set({ stripeSessionId: session.id, updatedAt: new Date() })
      .where(and(
        eq(orders.id, order.id),
        eq(orders.guestSessionId, access.session.id),
        eq(orders.status, "pending_payment"),
        or(isNull(orders.stripeSessionId), eq(orders.stripeSessionId, session.id)),
      )).returning({ stripeSessionId: orders.stripeSessionId });
    if (!stored || stored.stripeSessionId !== session.id) {
      const [current] = await db.select({ stripeSessionId: orders.stripeSessionId }).from(orders).where(eq(orders.id, order.id)).limit(1);
      if (current?.stripeSessionId !== session.id) return apiError("guest_order_changed", 409);
    }

    const response = NextResponse.json({ url: session.url }, { headers: privateHeaders });
    await setGuestSessionCookie(response, req, prepared.token, prepared.expiresAt);
    return response;
  }
  return apiError("checkout_failed", 503);
}

async function prepareOrder(
  token: string,
  guestSessionId: string,
  shippingMethod: "standard" | "registered",
  options: { envelope?: EnvelopeType; printMode?: PrintMode; destination?: MailDestination; voucherCode?: string },
): Promise<PrepareResult> {
  return db.transaction(async (tx) => {
    const [session] = await tx.select().from(guestOrderSessions).where(eq(guestOrderSessions.id, guestSessionId)).for("update").limit(1);
    if (!session || session.expiresAt <= new Date() || session.claimedByUserId) return { error: "guest_session_required", status: 401 };
    const [draft] = await tx.select().from(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, session.id)).for("update").limit(1);
    if (!draft) return { error: "not_found", status: 404 };

    let data;
    try { data = decodeGuestDraftData(draft.encryptedData); }
    catch { return { error: "guest_draft_unavailable", status: 503 }; }
    const ready = requiredGuestCheckoutData(data);
    if (!ready) return { error: "guest_addresses_required", status: 422 };
    if (shippingMethod === "registered" && !ready.sender.phone) return { error: "guest_sender_phone_required", status: 422 };
    if (!data.review || data.review.revision !== draft.revision || data.review.sha256 !== draft.sha256) return { error: "guest_review_required", status: 409 };

    let plaintext: Buffer;
    try { plaintext = decryptDocumentBytes(draft.pdfData); }
    catch (error) { const failure = documentReadFailure(error); return { error: failure.code, status: failure.status }; }
    if (plaintext.byteLength !== draft.pdfSize || createHash("sha256").update(plaintext).digest("hex") !== draft.sha256) return { error: "source_integrity_error", status: 409 };

    const [existing] = await tx.select().from(orders).where(eq(orders.guestSessionId, session.id)).for("update").limit(1);
    const expiresAt = new Date(Date.now() + GUEST_ORDER_TTL_MS);
    await tx.update(guestOrderSessions).set({ expiresAt }).where(eq(guestOrderSessions.id, session.id));

    if (existing) {
      if (existing.status === "paid" || existing.status === "sent") return { kind: "complete", orderId: existing.id };
      if (existing.status === "failed") return { error: "payment_failed", status: 409 };
      if (existing.status === "cancelled") {
        const attempt = session.checkoutAttempt + 1;
        await tx.update(guestOrderSessions).set({ checkoutAttempt: attempt }).where(eq(guestOrderSessions.id, session.id));
        const [reopened] = await tx.update(orders).set({ status: "pending_payment", stripeSessionId: null, paymentMethod: null, paidAt: null, updatedAt: new Date() })
          .where(and(eq(orders.id, existing.id), eq(orders.status, "cancelled"))).returning({ id: orders.id });
        if (!reopened) return { error: "guest_order_changed", status: 409 };
        return { kind: "pending", orderId: existing.id, sessionId: null, attempt, token, expiresAt, amountCents: existing.amountCents };
      }
      if (existing.status !== "pending_payment") return { error: "guest_order_changed", status: 409 };
      return { kind: "pending", orderId: existing.id, sessionId: existing.stripeSessionId, attempt: session.checkoutAttempt, token, expiresAt, amountCents: existing.amountCents };
    }

    const usesExtendedOptions = Boolean(options.envelope || options.printMode || options.destination || options.voucherCode);
    if (options.destination === "eu") return { error: "destination_coming_soon", status: 422 };
    const pages = usesExtendedOptions ? Math.max(1, draft.pageCount || 1) : 1;
    const basePricing = calculateMailPrice({
      method: shippingMethod,
      envelope: options.envelope,
      pages,
      printMode: options.printMode,
      destination: "domestic",
    });
    let discountCents = 0;
    let appliedVoucherCode: string | undefined;
    if (options.voucherCode) {
      const checked = validateVoucherCode(options.voucherCode, basePricing.subtotalCents);
      if (!checked.valid) return { error: "invalid_voucher", status: 422 };
      discountCents = checked.discountCents;
      appliedVoucherCode = checked.code;
    }
    const pricing = calculateMailPrice({
      method: shippingMethod,
      envelope: basePricing.envelope,
      pages,
      printMode: options.printMode,
      destination: options.destination,
      discountCents,
    });

    const [created] = await tx.insert(orders).values({
      userId: null,
      guestSessionId: session.id,
      shippingMethod,
      carrier: carrierForCountry(ready.sender.country),
      amountCents: pricing.totalCents,
      currency: CURRENCY,
      status: "pending_payment",
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
      snapshot: {
        kind: "letter",
        sourceDocument: "uploaded_pdf",
        title: draft.filename.replace(/\.pdf$/i, "") || "Uploaded PDF",
        sender: ready.sender,
        recipient: ready.recipient,
        recipientEmail: undefined,
        reference: "",
        subject: "",
        body: "",
        envelope: pricing.envelope,
        pages: Math.max(1, draft.pageCount || 1),
        printMode: options.printMode ?? "bw",
        destination: options.destination ?? "domestic",
        voucherCode: appliedVoucherCode,
        discountCents: pricing.discountCents || undefined,
        letterDate: new Date().toISOString(),
      },
    }).returning({ id: orders.id });
    if (!created) return { error: "checkout_failed", status: 500 };

    await tx.insert(orderDocuments).values({
      orderId: created.id,
      filename: draft.filename,
      pdfData: draft.pdfData,
      pdfSize: draft.pdfSize,
      sha256: draft.sha256,
      pageCount: draft.pageCount,
    });
    return { kind: "pending", orderId: created.id, sessionId: null, attempt: session.checkoutAttempt, token, expiresAt, amountCents: pricing.totalCents };
  });
}
