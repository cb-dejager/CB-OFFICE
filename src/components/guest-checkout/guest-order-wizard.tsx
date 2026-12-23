"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, CreditCard, FileText, LockKeyhole, Plus, ShieldCheck, UploadCloud } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { ApiError, api } from "@/lib/api-client";
import { Modal } from "@/components/ui/modal";
import { OriginalPreview } from "@/components/postal/original-preview";
import { formatMoney, shippingAmountCents } from "@/lib/pricing";
import { labelledAddressHints, parseAddressHint } from "@/lib/postal/address-hints";
import type { SenderInfo, ShippingMethod } from "@/lib/types";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const STEPS = ["guestOrder.step.document", "guestOrder.step.review", "guestOrder.step.address", "guestOrder.step.shipping", "guestOrder.step.payment"] as const;

type GuestRecipient = { name: string; line1: string; line2: string; country: "DE" };
type GuestDraft = {
  id: string; filename: string; pdfSize: number; pageCount: number; sha256: string; revision: number;
  sender: SenderInfo; recipient: GuestRecipient; reviewedAt: string | null; reviewedRevision: number | null; reviewedSha256: string | null;
};
type GuestOrder = {
  id: string; title: string; status: "pending_payment" | "paid" | "sent" | "cancelled" | "failed";
  amountCents: number; currency: string; shippingMethod: ShippingMethod; createdAt: string; paidAt: string | null;
  sentAt: string | null; trackingCode: string | null; filename: string | null; pageCount: number | null; canDownload: boolean;
};

type ApiErrorBody = { error?: string };

function emptySender(): SenderInfo {
  return { name: "", street: "", postalCode: "", city: "", country: "DE", email: "", phone: "" };
}
function emptyRecipient(): GuestRecipient { return { name: "", line1: "", line2: "", country: "DE" }; }

function suggestedSender(text: string): SenderInfo {
  const hint = parseAddressHint(labelledAddressHints(text).sender);
  return hint ? { ...emptySender(), ...hint } : emptySender();
}
function suggestedRecipient(text: string): GuestRecipient {
  const hint = parseAddressHint(labelledAddressHints(text).recipient);
  return hint ? { name: hint.name, line1: hint.street, line2: `${hint.postalCode} ${hint.city}`, country: "DE" } : emptyRecipient();
}
function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function GuestOrderWizard({ isLoggedIn = false, paymentStopped = false }: { isLoggedIn?: boolean; paymentStopped?: boolean }) {
  const { t, locale } = useI18n();
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState<GuestDraft | null>(null);
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [sender, setSender] = useState<SenderInfo>(emptySender);
  const [recipient, setRecipient] = useState<GuestRecipient>(emptyRecipient);
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>("standard");
  const [viewedPages, setViewedPages] = useState<number[]>([]);
  const [allPagesConfirmed, setAllPagesConfirmed] = useState(false);
  const [finalReviewConfirmed, setFinalReviewConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [errorCode, setErrorCode] = useState("");
  const [errorText, setErrorText] = useState("");
  const [noticeText, setNoticeText] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const totalPages = draft?.pageCount ?? 0;
  const allPagesViewed = totalPages > 0 && viewedPages.length === totalPages;
  const formattedTotal = formatMoney(shippingAmountCents(shippingMethod), locale);
  const canEdit = !order;
  const claimHref = isLoggedIn ? "/bestellingen/claim" : `/login?mode=register&next=${encodeURIComponent("/bestellingen/claim")}`;

  const rememberPage = useCallback((page: number, total: number) => {
    setViewedPages((current) => current.includes(page) ? current : [...current, page].filter((item) => item <= total));
  }, []);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const [savedDraft, savedOrder] = await Promise.all([
          api<GuestDraft>("/api/guest-checkout/draft").catch(() => null),
          api<{ order: GuestOrder }>("/api/guest-checkout/order").then((result) => result.order).catch(() => null),
        ]);
        if (!active) return;
        if (savedOrder) {
          setOrder(savedOrder);
          setShippingMethod(savedOrder.shippingMethod);
          setStep(4);
        }
        if (savedDraft && !savedOrder) {
          setDraft(savedDraft);
          setSender(savedDraft.sender);
          setRecipient(savedDraft.recipient);
          setStep(1);
          try {
            const response = await fetch("/api/guest-checkout/draft/source", { credentials: "same-origin", cache: "no-store", redirect: "error" });
            if (!response.ok) throw new Error("source unavailable");
            const blob = await response.blob();
            const restored = new File([blob], savedDraft.filename, { type: "application/pdf" });
            if (active) { setFile(restored); setFileUrl(URL.createObjectURL(restored)); }
          } catch {
            if (active) {
              setStep(0);
              setErrorCode("guest_session_required");
              setErrorText(t("guestOrder.error.restore"));
            }
          }
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    void restore();
    return () => { active = false; };
  }, [t]);

  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  async function uploadFile(selected: File | null) {
    setErrorCode(""); setErrorText(""); setNoticeText(""); setStatusMessage("");
    if (!selected) return;
    const isPdf = selected.type === "application/pdf" || (!selected.type && /\.pdf$/i.test(selected.name));
    if (!isPdf || selected.size < 1 || selected.size > MAX_FILE_BYTES) {
      setFile(null); setFileUrl(null); setDraft(null);
      setErrorCode("invalid_input");
      setErrorText(t("guestOrder.error.file"));
      return;
    }
    setBusy(true);
    setFile(selected);
    setFileUrl(URL.createObjectURL(selected));
    const body = new FormData();
    const upload = selected.type === "application/pdf" ? selected : new File([selected], selected.name, { type: "application/pdf" });
    body.append("file", upload);
    try {
      const result = await api<GuestDraft & { text: string; inspection: { nonA4PortraitPages: number[]; pagesWithAnnotations: number[]; hasDocumentActions: boolean } }>("/api/guest-checkout/draft", { method: "POST", body });
      const hints = labelledAddressHints(result.text);
      const nextSender = suggestedSender(result.text);
      const nextRecipient = suggestedRecipient(result.text);
      setDraft({ ...result, reviewedAt: null, reviewedRevision: null, reviewedSha256: null });
      setSender((previous) => previous.name || previous.street ? previous : nextSender);
      setRecipient((previous) => previous.name || previous.line1 ? previous : nextRecipient);
      setViewedPages([]); setAllPagesConfirmed(false); setFinalReviewConfirmed(false); setTermsAccepted(false);
      setStatusMessage(t("guestOrder.upload.ready", { pages: result.pageCount }));
      setStep(1);
      if (result.inspection.nonA4PortraitPages.length || result.inspection.pagesWithAnnotations.length || result.inspection.hasDocumentActions) {
        setNoticeText(t("guestOrder.review.technicalWarning"));
      } else if (hints.sender || hints.recipient) {
        setNoticeText(t("guestOrder.address.suggestionNote"));
      }
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorCode(code);
      setErrorText(code === "no_text" ? t("guestOrder.error.noText") : code === "too_many_pages" ? t("guestOrder.error.pages") : code === "too_much_text" ? t("guestOrder.error.textLength") : code === "document_encryption_not_configured" ? t("err.document_encryption_not_configured") : t("guestOrder.error.upload"));
      setFile(null); setFileUrl(null); setDraft(null);
    } finally { setBusy(false); }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    void uploadFile(event.target.files?.[0] ?? null);
    event.currentTarget.value = "";
  }

  async function saveAddressesAndContinue() {
    if (!draft) return;
    setBusy(true); setErrorCode(""); setErrorText(""); setStatusMessage("");
    try {
      const result = await api<{ revision: number }>("/api/guest-checkout/draft", {
        method: "PATCH", json: { revision: draft.revision, sender, recipient },
      });
      setDraft({ ...draft, revision: result.revision, sender, recipient, reviewedAt: null, reviewedRevision: null, reviewedSha256: null });
      setFinalReviewConfirmed(false);
      setStep(3);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorCode(code); setErrorText(code === "invalid_input" ? t("guestOrder.error.addresses") : t("guestOrder.error.save"));
    } finally { setBusy(false); }
  }

  async function startPayment() {
    if (!draft || !allPagesViewed || !allPagesConfirmed || !finalReviewConfirmed || !termsAccepted || busy) return;
    setBusy(true); setErrorCode(""); setErrorText(""); setStatusMessage("");
    try {
      const reviewed = await api<{ reviewedAt: string }>("/api/guest-checkout/review", {
        method: "POST", json: { revision: draft.revision, sha256: draft.sha256, acknowledged: true },
      });
      setDraft({ ...draft, reviewedAt: reviewed.reviewedAt, reviewedRevision: draft.revision, reviewedSha256: draft.sha256 });
      const checkout = await api<{ url: string; alreadyPaid?: boolean }>("/api/guest-checkout", {
        method: "POST", json: { shippingMethod, termsAccepted: true },
      });
      window.location.assign(checkout.url);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorCode(code);
      setErrorText(errorMessage(code, t));
      setBusy(false);
    }
  }

  async function resumePayment() {
    if (!order || busy) return;
    setBusy(true); setErrorCode(""); setErrorText("");
    try {
      const checkout = await api<{ url: string }>("/api/guest-checkout", {
        method: "POST", json: { shippingMethod: order.shippingMethod, termsAccepted: true },
      });
      window.location.assign(checkout.url);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorCode(code); setErrorText(errorMessage(code, t)); setBusy(false);
    }
  }

  async function downloadOriginal() {
    setErrorText("");
    try {
      const response = await fetch("/api/guest-checkout/order/document", { credentials: "same-origin", cache: "no-store", redirect: "error" });
      if (!response.ok) throw new ApiError((await response.json().catch(() => ({})) as ApiErrorBody).error ?? "generic", response.status);
      saveDownload(await response.blob(), order?.filename || "brief.pdf");
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorCode(code); setErrorText(errorMessage(code, t));
    }
  }

  function startOver() {
    setOrder(null); setDraft(null); setFile(null); setFileUrl(null);
    setSender(emptySender()); setRecipient(emptyRecipient()); setShippingMethod("standard");
    setViewedPages([]); setAllPagesConfirmed(false); setFinalReviewConfirmed(false); setTermsAccepted(false);
    setErrorCode(""); setErrorText(""); setNoticeText(""); setStatusMessage(""); setBusy(false); setInitializing(false);
    setStep(0);
  }

  function goBack() {
    setErrorText(""); setErrorCode("");
    setStep((current) => Math.max(0, current - 1));
  }

  const pageVariant = useMemo(() => ({
    initial: reducedMotion ? false : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: reducedMotion ? undefined : { opacity: 0, y: -5 },
    transition: { duration: reducedMotion ? 0 : 0.18, ease: "easeOut" as const },
  }), [reducedMotion]);

  if (order) {
    return <section className="guest-card mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
      <div className="flex items-start gap-3">
        <OrderStatusIcon status={order.status} />
        <div><p className="guest-eyebrow">{t("guestOrder.order.reference", { id: order.id.slice(0, 8).toUpperCase() })}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">{orderStatusTitle(order.status, t)}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">{orderStatusDescription(order.status, t)}</p></div>
      </div>
      <div className="grid gap-3 rounded-2xl bg-canvas p-4 sm:grid-cols-2">
        <SummaryRow label={t("guestOrder.summary.document")} value={order.filename ?? order.title} />
        <SummaryRow label={t("guestOrder.summary.status")} value={orderStatusTitle(order.status, t)} />
        <SummaryRow label={t("guestOrder.summary.shipping")} value={t(order.shippingMethod === "registered" ? "guestOrder.shipping.registered" : "guestOrder.shipping.standard")} />
        <SummaryRow label={t("guestOrder.summary.total")} value={formatMoney(order.amountCents, locale)} />
        {order.pageCount && <SummaryRow label={t("guestOrder.summary.pages")} value={String(order.pageCount)} />}
        {order.trackingCode && <SummaryRow label={t("guestOrder.summary.tracking")} value={order.trackingCode} />}
      </div>
      {paymentStopped && !errorText && order.status === "pending_payment" && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{t("guestOrder.paymentStopped")}</p>}
      {errorText && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errorText}</p>}
      <div className="flex flex-wrap gap-3">
        {order.canDownload && <button type="button" onClick={() => void downloadOriginal()} className="guest-button guest-button-secondary"><FileText size={16} aria-hidden />{t("guestOrder.order.downloadOriginal")}</button>}
        {order.status === "pending_payment" && <button type="button" onClick={() => void resumePayment()} disabled={busy} className="guest-button guest-button-primary"><CreditCard size={16} aria-hidden />{busy ? t("guestOrder.payment.opening") : t("guestOrder.payment.resume")}</button>}
        {order.status === "cancelled" && <button type="button" onClick={() => void resumePayment()} disabled={busy} className="guest-button guest-button-primary"><CreditCard size={16} aria-hidden />{busy ? t("guestOrder.payment.opening") : t("guestOrder.payment.retry")}</button>}
        <Link href={claimHref} className="guest-button guest-button-secondary"><LockKeyhole size={16} aria-hidden />{t(isLoggedIn ? "guestOrder.account.saveToAccount" : "guestOrder.account.create")}</Link>
        <RestartOrder order={order} onRestarted={startOver} />
      </div>
      <p className="text-xs leading-relaxed text-mute">{t("guestOrder.account.sameEmail")}</p>
      <Link href="/start" className="inline-flex text-sm font-semibold text-accent underline">{t("guestOrder.backStart")}</Link>
    </section>;
  }

  const stepLabel = (index: number) => t(STEPS[index]);
  const shippingPrice = formatMoney(shippingAmountCents(shippingMethod), locale);

  return <div className="mx-auto max-w-5xl space-y-5 pb-12">
    <header className="space-y-4">
      <div className="space-y-2">
        <p className="guest-eyebrow">{t("guestOrder.eyebrow")}</p>
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{t("guestOrder.title")}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-mute sm:text-base">{t("guestOrder.subtitle")}</p>
      </div>
      <ol aria-label={t("guestOrder.progress.label")} className="flex flex-wrap gap-1.5 sm:gap-2">
        {STEPS.map((key, index) => {
          const completed = index < step;
          const current = index === step;
          return (
            <li key={key} aria-current={current ? "step" : undefined} className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border p-2 text-xs font-semibold leading-tight sm:p-2.5 sm:text-sm ${current ? "border-accent/50 bg-brand-50 text-accent-deep" : completed ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-line bg-white text-mute"}`}>
              <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${current ? "bg-accent text-white" : "bg-white"}`}>{completed ? <Check size={13} aria-hidden /> : index + 1}</span>
              <span className="min-w-0 truncate">{stepLabel(index)}</span>
            </li>
          );
        })}
      </ol>
    </header>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="guest-card min-w-0 p-5 sm:p-7">
        {initializing ? <p role="status" className="text-sm text-mute">{t("common.loading")}</p> : <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} {...pageVariant} className="space-y-6">
            {step === 0 && <>
              <StepHeading number="1" title={t("guestOrder.document.heading")} text={t("guestOrder.document.help")} />
              <label htmlFor="guest-pdf" className={`guest-upload ${busy || !canEdit ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-accent"><UploadCloud size={24} aria-hidden /></span>
                <span className="min-w-0 flex-1"><strong className="block text-sm text-ink">{file ? file.name : t("guestOrder.document.choose")}</strong><span className="mt-1 block text-xs leading-relaxed text-mute">{file ? t("guestOrder.document.selected") : t("guestOrder.document.limit")}</span></span>
                <span className="rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold text-ink">{t("guestOrder.document.browse")}</span>
              </label>
              <input id="guest-pdf" className="sr-only" type="file" accept="application/pdf,.pdf" disabled={busy || !canEdit} onChange={onFileChange} />
              <div className="flex gap-3 rounded-xl border border-line bg-canvas p-4 text-sm leading-relaxed text-mute"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden /><p>{t("guestOrder.document.privacy")}</p></div>
              {draft && file && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">{statusMessage || t("guestOrder.upload.ready", { pages: draft.pageCount })}</div>}
              {errorText && <p role="alert" data-error-code={errorCode || undefined} className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errorText}</p>}
              <StepActions previous={null} next={draft && file ? () => setStep(1) : undefined} busy={busy} nextLabel={t("guestOrder.action.next")} />
            </>}

            {step === 1 && draft && file && <>
              <StepHeading number="2" title={t("guestOrder.review.heading")} text={t("guestOrder.review.help")} />
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950"><strong className="block">{t("guestOrder.review.warningTitle")}</strong><p className="mt-1">{t("guestOrder.review.warning")}</p></div>
              {statusMessage && <p role="status" className="text-sm font-medium text-emerald-800">{statusMessage}</p>}
              {noticeText && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-relaxed text-amber-950">{noticeText}</p>}
              <OriginalPreview key={draft.id + draft.revision} file={file} onPageRendered={rememberPage} />
              <p className="text-sm text-mute">{t("guestOrder.review.pagesViewed", { viewed: viewedPages.length, total: totalPages || "–" })}</p>
              {allPagesViewed ? <label className="flex items-start gap-3 rounded-xl border border-line bg-paper p-4 text-sm leading-relaxed"><input type="checkbox" className="mt-1 size-4 accent-accent" checked={allPagesConfirmed} onChange={(event) => setAllPagesConfirmed(event.target.checked)} /><span>{t("guestOrder.review.confirmAllPages")}</span></label> : <p role="status" className="text-sm text-mute">{t("guestOrder.review.viewEveryPage")}</p>}
              {errorText && <p role="alert" className="text-sm text-rose-800">{errorText}</p>}
              <StepActions previous={goBack} next={allPagesViewed && allPagesConfirmed ? () => setStep(2) : undefined} busy={busy} nextLabel={t("guestOrder.action.next")} />
            </>}

            {step === 2 && draft && <>
              <StepHeading number="3" title={t("guestOrder.address.heading")} text={t("guestOrder.address.help")} />
              <div className="grid gap-6 md:grid-cols-2">
                <fieldset className="space-y-3"><legend className="mb-1 text-sm font-bold text-ink">{t("guestOrder.address.sender")}</legend>
                  <TextField id="guest-sender-name" label={t("guestOrder.field.name")} required value={sender.name} onChange={(value) => setSender({ ...sender, name: value })} />
                  <TextField id="guest-sender-street" label={t("guestOrder.field.street")} required value={sender.street} onChange={(value) => setSender({ ...sender, street: value })} />
                  <div className="grid grid-cols-2 gap-3"><TextField id="guest-sender-postcode" label={t("guestOrder.field.postcode")} required value={sender.postalCode} onChange={(value) => setSender({ ...sender, postalCode: value })} /><TextField id="guest-sender-city" label={t("guestOrder.field.city")} required value={sender.city} onChange={(value) => setSender({ ...sender, city: value })} /></div>
                  <TextField id="guest-sender-email" type="email" label={t("guestOrder.field.email")} required value={sender.email} onChange={(value) => setSender({ ...sender, email: value })} />
                  <TextField id="guest-sender-phone" type="tel" label={t("guestOrder.field.phone")} value={sender.phone} onChange={(value) => setSender({ ...sender, phone: value })} />
                  <p className="text-xs text-mute">{t("guestOrder.address.countryGermany")}</p>
                </fieldset>
                <fieldset className="space-y-3"><legend className="mb-1 text-sm font-bold text-ink">{t("guestOrder.address.recipient")}</legend>
                  <TextField id="guest-recipient-name" label={t("guestOrder.field.name")} required value={recipient.name} onChange={(value) => setRecipient({ ...recipient, name: value })} />
                  <TextField id="guest-recipient-line1" label={t("guestOrder.field.street")} required value={recipient.line1} onChange={(value) => setRecipient({ ...recipient, line1: value })} />
                  <TextField id="guest-recipient-line2" label={t("guestOrder.field.postcodeCity")} required value={recipient.line2} onChange={(value) => setRecipient({ ...recipient, line2: value })} />
                  <p className="text-xs text-mute">{t("guestOrder.address.countryGermany")}</p>
                </fieldset>
              </div>
              {errorText && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errorText}</p>}
              <StepActions previous={goBack} next={() => void saveAddressesAndContinue()} busy={busy} nextLabel={t("guestOrder.action.saveContinue")} />
            </>}

            {step === 3 && draft && <>
              <StepHeading number="4" title={t("guestOrder.shipping.heading")} text={t("guestOrder.shipping.help")} />
              <div role="radiogroup" aria-label={t("guestOrder.shipping.heading")} className="grid gap-3 sm:grid-cols-2">
                {(["standard", "registered"] as const).map((method) => {
                  const price = formatMoney(shippingAmountCents(method), locale);
                  const selected = shippingMethod === method;
                  return <button key={method} type="button" role="radio" aria-checked={selected} onClick={() => setShippingMethod(method)} className={`rounded-2xl border p-4 text-left transition ${selected ? "border-accent bg-brand-50 ring-2 ring-accent/20" : "border-line bg-white hover:border-line-strong"}`}>
                    <span className="flex items-start justify-between gap-3"><span><strong className="block text-sm text-ink">{t(method === "registered" ? "guestOrder.shipping.registered" : "guestOrder.shipping.standard")}</strong><span className="mt-1 block text-xs leading-relaxed text-mute">{t(method === "registered" ? "guestOrder.shipping.registeredText" : "guestOrder.shipping.standardText")}</span></span><span className="text-sm font-bold tabular-nums text-ink">{price}</span></span>
                    <span className={`mt-4 grid size-5 place-items-center rounded-full border ${selected ? "border-accent bg-accent text-white" : "border-line-strong bg-white"}`}>{selected && <Check size={12} aria-hidden />}</span>
                  </button>;
                })}
              </div>
              <div className="flex gap-3 rounded-xl bg-canvas p-4 text-sm leading-relaxed text-mute"><LockKeyhole className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden /><p>{t("guestOrder.shipping.scope")}</p></div>
              <p className="text-xs text-mute">{t("guestOrder.shipping.vat")}</p>
              {errorText && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errorText}</p>}
              <StepActions previous={goBack} next={() => setStep(4)} busy={busy} nextLabel={t("guestOrder.action.reviewOrder")} />
            </>}

            {step === 4 && draft && <>
              <StepHeading number="5" title={t("guestOrder.payment.heading")} text={t("guestOrder.payment.help")} />
              <div className="divide-y divide-line rounded-2xl border border-line bg-white">
                <SummaryRow label={t("guestOrder.summary.document")} value={`${draft.filename} · ${draft.pageCount} ${t("guestOrder.summary.pagesUnit")}`} />
                <SummaryRow label={t("guestOrder.summary.sender")} value={`${sender.name}\n${sender.street}\n${sender.postalCode} ${sender.city}`} />
                <SummaryRow label={t("guestOrder.summary.recipient")} value={`${recipient.name}\n${recipient.line1}\n${recipient.line2}`} />
                <SummaryRow label={t("guestOrder.summary.shipping")} value={t(shippingMethod === "registered" ? "guestOrder.shipping.registered" : "guestOrder.shipping.standard")} />
                <SummaryRow label={t("guestOrder.summary.total")} value={shippingPrice} strong />
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-paper p-4 text-sm leading-relaxed"><input type="checkbox" className="mt-1 size-4 accent-accent" checked={finalReviewConfirmed} onChange={(event) => setFinalReviewConfirmed(event.target.checked)} /><span>{t("guestOrder.payment.confirmDocument")}</span></label>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-paper p-4 text-sm leading-relaxed"><input type="checkbox" className="mt-1 size-4 accent-accent" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} /><span>{t("guestOrder.payment.termsPrefix")} <Link href="/juridisch#voorwaarden" target="_blank" className="font-semibold text-accent underline">{t("footer.terms")}</Link> {t("guestOrder.payment.termsJoin")} <Link href="/juridisch#privacy" target="_blank" className="font-semibold text-accent underline">{t("footer.privacy")}</Link>.</span></label>
              <div className="rounded-xl bg-brand-50 p-4 text-sm leading-relaxed text-accent-deep"><strong className="block">{t("guestOrder.payment.optionalAccount")}</strong><p className="mt-1">{t("guestOrder.payment.optionalAccountText")}</p></div>
              {errorText && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{errorText}</p>}
              <StepActions previous={goBack} next={() => void startPayment()} busy={busy} nextLabel={busy ? t("guestOrder.payment.opening") : t("guestOrder.payment.pay", { amount: shippingPrice })} nextIcon={<CreditCard size={16} aria-hidden />} nextDisabled={!allPagesViewed || !allPagesConfirmed || !finalReviewConfirmed || !termsAccepted} />
            </>}
          </motion.div>
        </AnimatePresence>}
      </section>

      <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <div className="guest-card space-y-3 p-4 sm:p-5"><div className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck size={18} className="text-accent" aria-hidden />{t("guestOrder.trust.title")}</div><ul className="space-y-2 text-xs leading-relaxed text-mute"><li>• {t("guestOrder.trust.original")}</li><li>• {t("guestOrder.trust.encrypted")}</li><li>• {t("guestOrder.trust.noAccount")}</li></ul></div>
        <div className="guest-card space-y-2 p-4 sm:p-5"><p className="text-xs font-bold uppercase tracking-wide text-mute">{t("guestOrder.summary.total")}</p><p className="text-2xl font-bold tabular-nums text-ink">{formattedTotal}</p><p className="text-xs leading-relaxed text-mute">{t("guestOrder.shipping.vat")}</p></div>
      </aside>
    </div>
    <p className="text-xs leading-relaxed text-mute">{t("guestOrder.footer.note")} <Link href="/juridisch#privacy" className="font-semibold text-accent underline">{t("footer.privacy")}</Link>.</p>
  </div>;
}

export function GuestOrderSuccess({ sessionId, isLoggedIn = false }: { sessionId: string | null; isLoggedIn?: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const orderRef = useRef<GuestOrder | null>(null);
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [errorText, setErrorText] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    async function refresh() {
      try {
        const suffix = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
        const result = await api<{ order: GuestOrder }>(`/api/guest-checkout/order${suffix}`);
        if (active) {
          orderRef.current = result.order;
          setOrder(result.order);
          setErrorText("");
          setLoading(false);
        }
      } catch (error) {
        if (active) {
          setLoading(false);
          setErrorText(error instanceof ApiError && error.status === 401 ? t("guestOrder.error.sessionExpired") : t("guestOrder.error.orderLoad"));
        }
      }
      attempts++;
      const stillWaiting = !orderRef.current || orderRef.current.status === "pending_payment";
      if (active && attempts < 8 && stillWaiting) timer = setTimeout(refresh, 2500);
    }
    orderRef.current = null;
    void refresh();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [sessionId, refreshVersion, t]);

  async function download() {
    if (!order) return;
    setDownloadError("");
    try {
      const response = await fetch("/api/guest-checkout/order/document", { credentials: "same-origin", cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error("download failed");
      saveDownload(await response.blob(), order.filename || "brief.pdf");
    } catch { setDownloadError(t("guestOrder.error.download")); }
  }

  async function resumePayment() {
    if (!order || busy) return;
    setBusy(true); setErrorText("");
    try {
      const checkout = await api<{ url: string }>("/api/guest-checkout", {
        method: "POST", json: { shippingMethod: order.shippingMethod, termsAccepted: true },
      });
      window.location.assign(checkout.url);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "generic";
      setErrorText(errorMessage(code, t));
      setBusy(false);
    }
  }

  const status = order?.status ?? "pending_payment";
  const claimHref = isLoggedIn ? "/bestellingen/claim" : `/login?mode=register&next=${encodeURIComponent("/bestellingen/claim")}`;
  return <section className="guest-card mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
    <div className="flex items-start gap-3"><OrderStatusIcon status={status} /><div><p className="guest-eyebrow">{t("guestOrder.order.successEyebrow")}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">{orderStatusTitle(status, t)}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">{order ? orderStatusDescription(status, t) : t("guestOrder.order.waiting")}</p></div></div>
    {loading && <p role="status" className="text-sm text-mute">{t("common.loading")}</p>}
    {errorText && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{errorText}</p>}
    {order && <div className="grid gap-3 rounded-2xl bg-canvas p-4 sm:grid-cols-2"><SummaryRow label={t("guestOrder.order.referenceLabel")} value={`#${order.id.slice(0, 8).toUpperCase()}`} /><SummaryRow label={t("guestOrder.summary.status")} value={orderStatusTitle(order.status, t)} /><SummaryRow label={t("guestOrder.summary.document")} value={order.filename ?? order.title} /><SummaryRow label={t("guestOrder.summary.total")} value={formatMoney(order.amountCents, locale)} />{order.trackingCode && <SummaryRow label={t("guestOrder.summary.tracking")} value={order.trackingCode} />}</div>}
    {downloadError && <p role="alert" className="text-sm text-rose-800">{downloadError}</p>}
    <div className="flex flex-wrap gap-3">
      {order?.canDownload && <button type="button" onClick={() => void download()} className="guest-button guest-button-secondary"><FileText size={16} aria-hidden />{t("guestOrder.order.downloadOriginal")}</button>}
      {order?.status === "pending_payment" && <><p className="basis-full text-sm text-mute">{t("guestOrder.order.pendingPaymentNote")}</p><button type="button" onClick={() => void resumePayment()} disabled={busy} className="guest-button guest-button-primary"><CreditCard size={16} aria-hidden />{busy ? t("guestOrder.payment.opening") : t("guestOrder.payment.resume")}</button><button type="button" onClick={() => setRefreshVersion((version) => version + 1)} disabled={loading} className="guest-button guest-button-secondary">{t("guestOrder.order.checkStatus")}</button></>}
      {order && <Link href={claimHref} className="guest-button guest-button-secondary"><LockKeyhole size={16} aria-hidden />{t(isLoggedIn ? "guestOrder.account.saveToAccount" : "guestOrder.account.create")}</Link>}
      {order && <RestartOrder order={order} onRestarted={() => router.push("/bestellen")} />}
      <button type="button" onClick={() => router.push("/start")} className="guest-button guest-button-secondary">{t("guestOrder.backStart")}</button>
    </div>
    {order && <p className="text-xs leading-relaxed text-mute">{t("guestOrder.account.sameEmail")}</p>}
  </section>;
}

export function GuestOrderClaim() {
  const { t } = useI18n();
  const [message, setMessage] = useState(t("guestOrder.claim.working"));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    api<{ linkedOrders: number }>("/api/guest-checkout/claim", { method: "POST", json: {} })
      .then(() => { if (active) window.location.replace("/bestellingen"); })
      .catch((error) => {
        if (!active) return;
        const code = error instanceof ApiError ? error.code : "generic";
        setFailed(true);
        setMessage(code === "guest_account_email_mismatch" ? t("guestOrder.claim.emailMismatch") : code === "guest_session_required" ? t("guestOrder.claim.sessionMissing") : t("guestOrder.claim.failed"));
      });
    return () => { active = false; };
  }, [t]);
  return <section className="guest-card mx-auto max-w-2xl space-y-4 p-6 sm:p-8"><h1 className="text-2xl font-bold text-ink">{t("guestOrder.claim.title")}</h1><p role={failed ? "alert" : "status"} className="text-sm leading-relaxed text-mute">{message}</p>{failed && <Link href="/mijn-post" className="font-semibold text-accent underline">{t("guestOrder.backAccount")}</Link>}</section>;
}

function OrderStatusIcon({ status }: { status: GuestOrder["status"] }) {
  const [Icon, tone] = status === "paid" || status === "sent"
    ? [CheckCircle2, "bg-emerald-50 text-emerald-700"] as const
    : status === "pending_payment"
      ? [Clock, "bg-amber-50 text-amber-700"] as const
      : [AlertTriangle, "bg-rose-50 text-rose-700"] as const;
  return <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tone}`}><Icon size={23} aria-hidden /></span>;
}

/** One guest session holds one order, so another letter starts with a clean session. */
function RestartOrder({ order, onRestarted }: { order: GuestOrder; onRestarted: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const paid = order.status === "paid" || order.status === "sent";
  const id = order.id.slice(0, 8).toUpperCase();

  async function restart() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api("/api/guest-checkout/restart", { method: "POST", json: {} });
      onRestarted();
    } catch (cause) {
      setError(errorMessage(cause instanceof ApiError ? cause.code : "generic", t));
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={() => setOpen(true)} className="guest-button guest-button-secondary"><Plus size={16} aria-hidden />{t("guestOrder.restart")}</button>
    <Modal
      open={open} onClose={() => { if (!busy) setOpen(false); }} size="sm" title={t("guestOrder.restartTitle")}
      description={t(paid ? "guestOrder.restartText" : "guestOrder.restartUnpaidText", { id: `#${id}` })}
      footer={<>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="guest-button guest-button-secondary">{t("common.cancel")}</button>
        <button type="button" onClick={() => void restart()} disabled={busy} className="guest-button guest-button-primary">{busy ? t("common.loading") : t("guestOrder.restartConfirm")}</button>
      </>}
    >{error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}</Modal>
  </>;
}

function StepHeading({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="space-y-2"><p className="guest-eyebrow">{number}</p><h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h2><p className="text-sm leading-relaxed text-mute">{text}</p></div>;
}

function TextField({ id, label, value, onChange, required = false, type = "text" }: { id: string; label: string; value: string; onChange: (value: string) => void; required?: boolean; type?: string }) {
  return <label htmlFor={id} className="block space-y-1.5 text-sm font-semibold text-ink"><span>{label}{required ? " *" : ""}</span><input id={id} type={type} value={value} required={required} maxLength={type === "email" ? 254 : 200} onChange={(event) => onChange(event.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-normal outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15" /></label>;
}

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex min-w-0 items-start justify-between gap-4 p-4"><span className="shrink-0 text-xs font-semibold text-mute">{label}</span><span className={`min-w-0 whitespace-pre-line break-words text-right text-sm ${strong ? "font-bold text-ink" : "font-medium text-ink-2"}`}>{value}</span></div>;
}

function StepActions({ previous, next, busy, nextLabel, nextIcon, nextDisabled }: { previous: (() => void) | null; next?: (() => void); busy: boolean; nextLabel: string; nextIcon?: ReactNode; nextDisabled?: boolean }) {
  const { t } = useI18n();
  return <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
    {previous ? <button type="button" onClick={previous} disabled={busy} className="guest-button guest-button-secondary"><ArrowLeft size={18} aria-hidden />{t("guestOrder.action.previous")}</button> : <span />}
    <button type="button" onClick={next} disabled={!next || busy || nextDisabled} className="guest-button guest-button-primary guest-button-lg min-h-14 w-full justify-center text-base disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{busy ? t("common.saving") : <>{nextIcon}{nextLabel}</>}<ArrowRight size={18} aria-hidden /></button>
  </div>;
}

function errorMessage(code: string, t: (key: import("@/i18n/messages").MessageKey) => string) {
  if (code === "payments_not_ready") return t("guestOrder.error.paymentsNotReady");
  if (code === "guest_session_required" || code === "guest_session_claimed") return t("guestOrder.error.sessionExpired");
  if (code === "guest_review_required") return t("guestOrder.error.reviewRequired");
  if (code === "guest_addresses_required") return t("guestOrder.error.addresses");
  if (code === "payment_status_unknown") return t("err.payment_status_unknown");
  if (code === "order_already_paid") return t("err.order_already_paid");
  if (code === "payment_failed") return t("guestOrder.error.paymentFailed");
  if (code === "payment_pending") return t("guestOrder.error.paymentPending");
  if (code === "stripe_session_unknown") return t("guestOrder.error.paymentUnknown");
  if (code === "source_integrity_error") return t("err.source_integrity_error");
  if (code === "document_unavailable") return t("err.document_unavailable");
  return t("guestOrder.error.checkout");
}

function orderStatusTitle(status: GuestOrder["status"], t: (key: import("@/i18n/messages").MessageKey) => string) {
  return t(`guestOrder.status.${status}` as import("@/i18n/messages").MessageKey);
}
function orderStatusDescription(status: GuestOrder["status"], t: (key: import("@/i18n/messages").MessageKey) => string) {
  return t(`guestOrder.statusText.${status}` as import("@/i18n/messages").MessageKey);
}
