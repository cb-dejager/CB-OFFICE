"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowRight, Check, ChevronDown, CreditCard, FileText, Lock, Mail, Plus, ShieldCheck, Sparkles, Tag, Truck, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useAppUser } from "@/components/auth/app-session";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, EmptyState, Kicker, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { LetterStatusBadge } from "@/components/status-badges";
import { SenderSelect } from "@/components/profiles/sender-select";
import { useCollection } from "@/hooks/use-collection";
import { storedSenderKey, useSenderProfiles } from "@/hooks/use-sender-profiles";
import { CheckoutAgenda } from "@/components/agenda/checkout-agenda";
import { PickupNotice } from "@/components/postal/pickup-notice";
import { WhyCheaperCard } from "@/components/postal/why-cheaper-card";
import { RoadmapBadge } from "@/components/ui/roadmap-badge";
import { fulfillmentIssue } from "@/lib/letters/preflight";
import { useLetterLink } from "@/hooks/use-letter-link";
import { api, describeError } from "@/lib/api-client";
import { isProfileComplete } from "@/lib/profile/repository";
import {
  COLOR_PER_PAGE_CENTS,
  ENVELOPE_PRICES_CENTS,
  PRO_PRICE_CENTS,
  SHIPPING_PRICES_CENTS,
  calculateMailPrice,
  carrierForCountry,
  formatMoney,
  type EnvelopeType,
  type PrintMode,
} from "@/lib/pricing";
import type { LetterDto, PlanType, ShippingMethod } from "@/lib/types";

export function CheckoutView({
  initialLetterId,
  initialProfileId,
  cancelled,
  demoMode,
  paymentsReady,
  plan,
}: {
  initialLetterId?: string;
  initialProfileId?: string;
  cancelled: boolean;
  demoMode: boolean;
  paymentsReady: boolean;
  plan?: PlanType;
}) {
  const { t, locale } = useI18n();
  const reducedMotion = useReducedMotion();
  const appUser = useAppUser();
  const simulated = demoMode;
  const activePlan: PlanType = plan ?? appUser?.plan ?? "free";
  const toast = useToast();
  const router = useRouter();
  const letters = useCollection<LetterDto>("/api/letters");

  const [chosenLetterId, setChosenLetterId] = useState<string | undefined>(initialLetterId);
  const initialShipping = useSearchParams().get("shipping");
  const isDe = locale === "de";
  const [method, setMethod] = useState<ShippingMethod>(initialShipping === "registered" ? "registered" : "standard");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [envelope, setEnvelope] = useState<EnvelopeType>("dl_window");
  const [printMode, setPrintMode] = useState<PrintMode>("bw");
  // DE-only MVP scope: non-German destinations are shown as "Binnenkort" / "Bald".
  const destination = "domestic" as const;
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<{ code: string; discountCents: number; label: string } | null>(null);
  const [paying, setPaying] = useState<null | "letter" | "pro">(null);

  const selectable = useMemo(
    () => letters.items.filter((letter) => letter.status === "draft" || letter.status === "ready"),
    [letters.items],
  );
  const selected = chosenLetterId ? selectable.find((letter) => letter.id === chosenLetterId) : selectable[0];

  // Leaving the payment page keeps the order; its letter is therefore no longer in this list.
  const unpaidOrder = cancelled && chosenLetterId === initialLetterId && letters.items.some((letter) => letter.id === initialLetterId && letter.status === "ordered");

  const key = storedSenderKey(selected, selected?.id === initialLetterId ? initialProfileId : undefined);
  const senders = useSenderProfiles(key, selected?.id ?? "checkout");
  const profile = senders.activeProfile;
  const profileReady = senders.ready && isProfileComplete(profile);
  const issue = selected?.senderMissing ? "sender_missing" : selected ? fulfillmentIssue(selected) : null;
  const letterLink = useLetterLink(senders.selectedKey);
  const basePricing = calculateMailPrice({ method, envelope, pages: 1, printMode, destination });
  const pricing = calculateMailPrice({
    method,
    envelope,
    pages: 1,
    printMode,
    destination,
    discountCents: voucher?.discountCents ?? 0,
  });
  const amount = pricing.totalCents;
  const carrier = carrierForCountry(profile.country);
  const carrierName = carrier === "postnl" ? "PostNL" : "Deutsche Post";

  async function applyVoucher() {
    const code = voucherInput.trim();
    if (!code || voucherBusy) return;
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await fetch("/api/vouchers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotalCents: basePricing.subtotalCents }),
      });
      const data = (await res.json()) as
        | { valid: true; code: string; discountCents: number; labelNl: string; labelDe: string }
        | { valid: false; reason: string };
      if (!res.ok || !data.valid) {
        setVoucher(null);
        setVoucherError(isDe ? "Code nicht gültig." : "Code niet geldig.");
        return;
      }
      setVoucher({ code: data.code, discountCents: data.discountCents, label: isDe ? data.labelDe : data.labelNl });
    } catch {
      setVoucherError(isDe ? "Prüfung fehlgeschlagen." : "Controleren mislukt.");
    } finally {
      setVoucherBusy(false);
    }
  }

  function openCheckout(result: { url: string; demo?: boolean }) {
    // A hard navigation would discard a memory-only session in a restricted iframe.
    if (result.demo) {
      const url = new URL(result.url, window.location.origin);
      if (url.pathname !== "/checkout/success") throw new Error("Invalid return URL");
      router.push(`/checkout/success${url.search}`);
      return;
    }
    window.location.assign(result.url);
  }

  async function pay() {
    if (!selected || !profileReady || issue) return;
    setPaying("letter");
    try {
      const result = await api<{ url: string; demo?: boolean }>("/api/checkout", {
        method: "POST",
        json: {
          kind: "letter",
          letterId: selected.id,
          shippingMethod: method,
          sender: senders.sender,
          envelope,
          printMode,
          destination,
          ...(voucher ? { voucherCode: voucher.code } : {}),
        },
      });
      openCheckout(result);
    } catch (error) {
      toast.error(describeError(error, t));
      setPaying(null);
    }
  }

  async function subscribe() {
    setPaying("pro");
    try {
      const result = await api<{ url: string; demo?: boolean }>("/api/checkout", { method: "POST", json: { kind: "subscription" } });
      openCheckout(result);
    } catch (error) {
      toast.error(describeError(error, t));
      setPaying(null);
    }
  }

  const shippingOptions: Array<{
    key: ShippingMethod;
    title: string;
    text: string;
    icon: typeof Mail;
  }> = [
    { key: "standard", title: t("checkout.standardTitle"), text: t("checkout.standardText"), icon: Mail },
    { key: "registered", title: t("checkout.registeredTitle"), text: t("checkout.registeredText"), icon: ShieldCheck },
  ];

  return (
    <div className="space-y-8">
      <PageHeader title={t("checkout.title")} description={t(simulated ? "checkout.demoSubtitle" : "checkout.subtitle")} />

      {unpaidOrder ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm leading-relaxed text-brand-900">
          <p className="min-w-0 flex-[1_1_260px]"><strong className="block">{t("checkout.unpaidTitle")}</strong>{t("checkout.unpaidText")}</p>
          <LinkButton href="/bestellingen" variant="outline">{t("checkout.unpaidCta")}</LinkButton>
        </div>
      ) : cancelled ? (
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm font-medium text-brand-800">{t("checkout.cancelled")}</div>
      ) : null}

      {simulated ? (
        <div className="flex items-start gap-3 rounded-[1.2rem] border border-[#6f42ec29] bg-[#f5f3ff] px-5 py-4 text-sm text-ink-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          {t("checkout.demoNotice")}
        </div>
      ) : !paymentsReady ? (
        <div role="alert" className="flex items-start gap-3 rounded-[1.2rem] border border-brand-200 bg-brand-50 px-5 py-4 text-sm leading-relaxed text-brand-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p><strong className="block">{t("checkout.unavailableTitle")}</strong>{t("checkout.unavailableText")}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 min-[1120px]:grid-cols-[minmax(0,1.8fr)_minmax(290px,1fr)]">
        <div className="min-w-0 space-y-6">
          {/* 1. Letter */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-950">{t("checkout.selectLetter")}</h2>
                <p className="text-sm text-slate-500">{t("checkout.selectLetterText")}</p>
              </div>
            </div>

            <div className="mt-5">
              {letters.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </div>
              ) : selectable.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title={t("checkout.noLetters")}
                  action={<LinkButton href="/start" icon={<Plus className="h-4 w-4" aria-hidden="true" />}>{t("checkout.noLetterCta")}</LinkButton>}
                />
              ) : (
                <div role="radiogroup" aria-label={t("checkout.selectLetter")} className="grid grid-cols-1 gap-3">
                  {!selected && !unpaidOrder && <p role="alert" className="text-sm text-rose-800">{t("letters.notFound")}. {t("checkout.selectLetterText")}</p>}
                  {selectable.map((letter) => {
                    const active = selected?.id === letter.id;
                    return (
                      <button
                        key={letter.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setChosenLetterId(letter.id)}
                        className={`flex min-w-0 items-center gap-2.5 rounded-[1.1rem] sm:gap-4 border p-4 text-left transition ${
                          active
                            ? "border-accent bg-[#f5f3ff]/80 shadow-[0_0_0_3px_#7c5cf51f]"
                            : "border-line bg-white hover:border-line-strong"
                        }`}
                      >
                        <span
                          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${
                            active ? "border-brand-600 bg-brand-600" : "border-slate-300 bg-white"
                          }`}
                        >
                          {active ? <Check className="h-3 w-3 text-white" aria-hidden="true" /> : null}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-bold text-ink sm:text-base">{letter.title || t("letters.untitled")}</p>
                          <p className="truncate text-xs text-slate-500">
                            {letter.recipientName || t("common.none")} · {letter.subject || t("common.none")}
                          </p>
                        </div>
                        {letter.kind === "form" ? (
                          <Badge tone="brand" className="hidden shrink-0 sm:inline-flex">{t("form.badge")}</Badge>
                        ) : null}
                        <span className="hidden sm:block"><LetterStatusBadge status={letter.status} /></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {/* 2. Shipping */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
                <Truck className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-semibold text-slate-950">{t("checkout.shippingTitle")}</h2>
            </div>

            <div role="radiogroup" aria-label={t("checkout.shippingTitle")} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {shippingOptions.map((option) => {
                const active = method === option.key;
                const Icon = option.icon;
                const price = SHIPPING_PRICES_CENTS[option.key];
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMethod(option.key)}
                    className={`relative flex flex-col rounded-[1.25rem] border p-5 text-left transition ${
                      active
                        ? "border-accent bg-[#f5f3ff]/80 shadow-[0_0_0_3px_#7c5cf51f]"
                        : "border-line bg-white hover:border-line-strong"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${active ? "bg-accent text-white" : "bg-paper text-ink-2"}`}>
                        <Icon className="size-5" aria-hidden />
                      </span>
                      {option.key === "registered" && <Badge tone="accent" className="max-w-[12rem] text-center">{t("checkout.recommended")}</Badge>}
                    </div>
                    <p className="mt-4 font-semibold text-slate-950">{option.title}</p>
                    <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{option.text}</p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-1 border-t border-slate-200/80 pt-4">
                      <span className="text-xs text-slate-500">{t("checkout.carrierFor", { carrier: carrierName })}</span>
                      <span className="text-xl font-semibold whitespace-nowrap text-slate-950">{formatMoney(price, locale)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <button
                type="button"
                aria-expanded={showMoreOptions}
                onClick={() => setShowMoreOptions((open) => !open)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 transition hover:text-brand-600"
              >
                <ChevronDown className={`size-3.5 transition ${showMoreOptions ? "rotate-180" : ""}`} aria-hidden />
                {isDe ? "Weitere Versandoptionen & Gutschein" : "Meer verzendopties & Gutscheincode"}
              </button>

              {showMoreOptions && (
                <div className="mt-3 space-y-4 rounded-2xl border border-line bg-canvas p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
                        {isDe ? "Umschlag" : "Envelop"}
                      </span>
                      <div className="grid gap-1.5">
                        {(["dl_window", "c4_window"] as const).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setEnvelope(key)}
                            className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              envelope === key
                                ? "border-brand-600 bg-white text-brand-700 shadow-xs"
                                : "border-line bg-white/70 text-mute hover:text-ink"
                            }`}
                          >
                            {key === "dl_window"
                              ? isDe
                                ? "DIN lang (Standard)"
                                : "DIN lang (standaard)"
                              : `C4 (+${formatMoney(ENVELOPE_PRICES_CENTS.c4_window, locale)})`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
                        {isDe ? "Druck" : "Print"}
                      </span>
                      <div className="grid gap-1.5">
                        {(["bw", "color"] as const).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setPrintMode(key)}
                            className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              printMode === key
                                ? "border-brand-600 bg-white text-brand-700 shadow-xs"
                                : "border-line bg-white/70 text-mute hover:text-ink"
                            }`}
                          >
                            {key === "bw"
                              ? isDe
                                ? "Schwarz-Weiß"
                                : "Zwart-wit"
                              : `${isDe ? "Farbe" : "Kleur"} (+${formatMoney(COLOR_PER_PAGE_CENTS, locale)})`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
                        {isDe ? "Ziel (MVP)" : "Bestemming (MVP)"}
                      </span>
                      <div className="grid gap-1.5">
                        <div className="rounded-xl border border-brand-600 bg-white px-3 py-2 text-xs font-semibold text-brand-700 shadow-xs">
                          {isDe ? "Deutschland (DE→DE / NL→DE)" : "Duitsland (DE→DE / NL→DE)"}
                        </div>
                        <Link
                          href="/roadmap#intl_shipping"
                          className="flex items-center justify-between gap-1.5 rounded-xl border border-line bg-white/70 px-3 py-1.5 text-[11px] font-semibold text-mute hover:text-ink"
                        >
                          <span>{isDe ? "Weitere Länder" : "Andere landen"}</span>
                          <RoadmapBadge feature="intl_shipping" locale={isDe ? "de" : "nl"} />
                        </Link>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="checkout-voucher" className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-faint">
                      <Tag className="size-3" aria-hidden />
                      {isDe ? "Gutschein / Referral / Guthaben" : "Gutscheincode / referral / tegoed"}
                    </label>
                    {voucher ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                        <span>
                          {voucher.code} · {voucher.label} (−{formatMoney(pricing.discountCents, locale)})
                        </span>
                        <button type="button" onClick={() => { setVoucher(null); setVoucherInput(""); }} aria-label="Remove">
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          id="checkout-voucher"
                          type="text"
                          value={voucherInput}
                          onChange={(e) => { setVoucherInput(e.target.value.toUpperCase()); setVoucherError(null); }}
                          placeholder="NIEUWJAAR2027"
                          className="h-9 flex-1 rounded-xl border border-line-strong bg-white px-3 text-xs text-ink outline-none focus:border-brand-600"
                        />
                        <button
                          type="button"
                          disabled={voucherBusy || !voucherInput.trim()}
                          onClick={() => void applyVoucher()}
                          className="h-9 rounded-xl border border-line-strong bg-white px-4 text-xs font-bold text-ink hover:border-ink disabled:opacity-50"
                        >
                          {voucherBusy ? "…" : isDe ? "Anwenden" : "Toepassen"}
                        </button>
                      </div>
                    )}
                    {voucherError && <p role="alert" className="mt-1 text-xs text-rose-700">{voucherError}</p>}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* Pro upsell */}
          <div
            id="pro"
            className="store-pcard-popular scroll-mt-24 relative overflow-hidden p-6 sm:p-7"
          >
            <div className="relative flex flex-wrap items-center justify-between gap-5">
              <div className="max-w-md flex-[1_0_200px]">
                <span className="eyebrow">Pro</span>
                <h2 className="mt-2.5 text-lg font-semibold tracking-[-0.02em] text-ink">{t("checkout.proTitle")}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-mute">{t("checkout.proText")}</p>
              </div>
              {activePlan === "pro" ? (
                <Badge tone="success" className="self-start">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Pro
                </Badge>
              ) : (
                <Button
                  variant="primary"
                  size="lg"
                  loading={paying === "pro"}
                  disabled={paying !== null || (!paymentsReady && !simulated)}
                  onClick={subscribe}
                  className="shrink-0"
                >
                  {t("checkout.proCta", { price: formatMoney(PRO_PRICE_CENTS, locale) })}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Summary */}
        <aside className="min-w-0 [overflow-wrap:anywhere] min-[1120px]:sticky min-[1120px]:top-6 min-[1120px]:self-start">
          <Card className="space-y-5 p-5 sm:p-6">
            <Kicker>{t("checkout.summary")}</Kicker>

            {!selected?.senderMissing && (senders.options.length > 1 || senders.missing) ? (
              <div className="space-y-1.5">
                <label htmlFor="checkout-sender" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
                  {t("gen.senderSelect")}
                </label>
                <SenderSelect
                  id="checkout-sender"
                  options={senders.options}
                  value={senders.selectedKey}
                  onChange={(value) => { senders.setSelectedKey(value); toast.info(t("sender.review")); }}
                  disabled={paying !== null}
                />
              </div>
            ) : null}

            <div className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("checkout.summaryLetter")}</p>
                <p className="mt-1 font-semibold text-slate-900">{selected?.title ?? t("common.none")}</p>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(126px,100%),1fr))] gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("checkout.sender")}</p>
                  <p className="mt-1 text-slate-700">{profile.fullName || t("common.none")}</p>
                  <p className="text-slate-500">{profile.street}</p>
                  <p className="text-slate-500">
                    {profile.postalCode} {profile.city}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("checkout.recipient")}</p>
                  <p className="mt-1 text-slate-700">{selected?.recipientName || t("common.none")}</p>
                  <p className="text-slate-500">{selected?.recipientLine1}</p>
                  <p className="text-slate-500">{selected?.recipientLine2}</p>
                </div>
              </div>
            </div>

            <CheckoutAgenda letterId={selected?.id} />
            {issue && selected && (
              <div role="alert" className="space-y-2 rounded-xl border border-rose-100 bg-rose-50 p-3.5 text-[13px] leading-relaxed text-rose-800">
                <p>{t(`err.${issue}`)}</p>
                <Link className="font-bold underline underline-offset-2" href={letterLink(`/brieven/${selected.id}`)}>{t("agenda.editLetter")}</Link>
              </div>
            )}

            <div className="space-y-2 border-t border-slate-200 pt-5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>
                  {t("checkout.shipping")} · {t(method === "registered" ? "orders.methodRegistered" : "orders.methodStandard")}
                </span>
                <motion.span key={`shipping-${pricing.baseCents}`} initial={reducedMotion ? false : { opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.16 }}>{formatMoney(pricing.baseCents, locale)}</motion.span>
              </div>
              {pricing.envelopeCents > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isDe ? "C4 A4-Umschlag (ungefaltet)" : "C4 A4-envelop (ongevouwen)"}</span>
                  <span>+ {formatMoney(pricing.envelopeCents, locale)}</span>
                </div>
              )}
              {pricing.colorCents > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isDe ? "Farbdruck" : "Kleurendruk"}</span>
                  <span>+ {formatMoney(pricing.colorCents, locale)}</span>
                </div>
              )}
              {pricing.destinationCents > 0 && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isDe ? "Ziel EU / NL" : "Bestemming EU / NL"}</span>
                  <span>+ {formatMoney(pricing.destinationCents, locale)}</span>
                </div>
              )}
              {pricing.discountCents > 0 && voucher && (
                <div className="flex items-center justify-between font-medium text-emerald-700">
                  <span>{voucher.code}</span>
                  <span>− {formatMoney(pricing.discountCents, locale)}</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1 text-base font-semibold text-slate-950">
                <span>{t("checkout.total")}</span>
                <motion.span key={`total-${amount}`} aria-live="polite" initial={reducedMotion ? false : { opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.16 }}>{formatMoney(amount, locale)}</motion.span>
              </div>
              <p className="text-xs text-slate-500">
                {isDe
                  ? "Inkl. Abholung in Deutschland – deshalb günstiger als internationaler Versand."
                  : "Incl. ophaling in Duitsland — daarom goedkoper dan internationaal verzenden."}
              </p>
              <PickupNotice />
            </div>

            <WhyCheaperCard compact />

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-paper p-3 text-xs leading-relaxed text-ink-2">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-accent"
              />
              <span>
                {isDe ? "Ich habe die " : "Ik heb de "}
                <Link href="/agb" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">
                  AGB
                </Link>
                {isDe ? ", die " : ", de "}
                <Link href="/datenschutz" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">
                  {isDe ? "Datenschutzerklärung" : "privacyverklaring"}
                </Link>
                {isDe ? " und das " : " en het "}
                <Link href="/widerrufsrecht" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">
                  {isDe ? "Widerrufsrecht" : "herroepingsrecht"}
                </Link>
                {isDe ? " gelesen." : " gelezen."}
              </span>
            </label>

            {!profileReady && !senders.missing && !senders.loading ? (
              <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t("checkout.senderMissing")}{" "}
                  <Link href="/profiel" className="underline underline-offset-2">
                    {t("gen.profileLink")}
                  </Link>
                </span>
              </p>
            ) : null}

            <Button
              size="lg"
              variant="accent"
              className="w-full"
              loading={paying === "letter"}
              disabled={!selected || !!issue || !profileReady || !termsAccepted || paying !== null || (!paymentsReady && !simulated)}
              onClick={pay}
              icon={<Lock className="h-4 w-4" aria-hidden="true" />}
            >
              {t(simulated ? "checkout.demoButton" : "checkout.payButton", { amount: formatMoney(amount, locale) })}
            </Button>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {["Stripe", "iDEAL"].map((label) => (
                  <span key={label} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                    <CreditCard className="h-3 w-3" aria-hidden="true" />
                    {label}
                  </span>
                ))}
                <Link href="/roadmap#sepa" className="inline-flex items-center gap-1 rounded-md border border-line bg-paper px-2 py-1 text-[11px] text-mute hover:text-ink">
                  SEPA <RoadmapBadge feature="sepa" locale={isDe ? "de" : "nl"} />
                </Link>
              </div>
              <p className="text-xs leading-relaxed text-mute">{t("checkout.secureNote")}</p>
            </div>
          </Card>
        </aside>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-50/70 p-4 sm:p-5">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-accent"><FileText size={19} aria-hidden /></span>
          <div><p className="font-semibold text-ink">{t("checkout.uploadedPdfTitle")}</p><p className="mt-1 max-w-2xl text-sm leading-relaxed text-mute">{t("checkout.uploadedPdfText")}</p></div>
        </div>
        <Link href="/bestellen" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-bold text-ink hover:border-accent hover:text-accent">{t("checkout.uploadedPdfCta")}<ArrowRight size={15} aria-hidden /></Link>
      </div>
    </div>
  );
}
