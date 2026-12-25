"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Gift, Mail, Minus, Plus, Send, Sparkles, Tag, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { RoadmapBadge } from "@/components/ui/roadmap-badge";
import { PickupNotice } from "@/components/postal/pickup-notice";
import {
  calculateMailPrice,
  COLOR_PER_PAGE_CENTS,
  ENVELOPE_PRICES_CENTS,
  EXTRA_PAGE_CENTS,
  formatMoney,
  INCLUDED_PAGES,
  LETTER_BUNDLES,
  MAX_CALCULATOR_PAGES,
  REFERRAL_CREDIT_CENTS,
  SHIPPING_PRICES_CENTS,
  type EnvelopeType,
  type PrintMode,
} from "@/lib/pricing";

type Method = "standard" | "registered";

interface AppliedVoucher {
  code: string;
  discountCents: number;
  labelNl: string;
  labelDe: string;
  isPreview?: boolean;
}

/** Interactive price configurator wired to `src/lib/pricing.ts` and `/api/vouchers/validate`. */
export function PriceCalculator() {
  const { t, locale } = useI18n();
  const isDe = locale === "de";

  const [method, setMethod] = useState<Method>("standard");
  const [envelopeChoice, setEnvelopeChoice] = useState<EnvelopeType>("dl_window");
  const [pages, setPages] = useState(2);
  const [printMode, setPrintMode] = useState<PrintMode>("bw");
  // DE-only MVP scope: destination stays domestic Germany; EU/NL is shown as "Binnenkort".
  const destination = "domestic" as const;

  const [showVoucher, setShowVoucher] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null);

  const forcedC4 = pages > 5;
  const effectiveEnvelope: EnvelopeType = forcedC4 ? "c4_window" : envelopeChoice;

  const baseBreakdown = calculateMailPrice({
    method,
    envelope: effectiveEnvelope,
    pages,
    printMode,
    destination,
  });

  const breakdown = calculateMailPrice({
    method,
    envelope: effectiveEnvelope,
    pages,
    printMode,
    destination,
    discountCents: voucher?.discountCents ?? 0,
  });

  async function applyVoucher(event: FormEvent) {
    event.preventDefault();
    const code = voucherInput.trim();
    if (!code || voucherBusy) return;
    setVoucherBusy(true);
    setVoucherError(null);
    try {
      const res = await fetch("/api/vouchers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotalCents: baseBreakdown.subtotalCents }),
      });
      const data = (await res.json()) as
        | { valid: true; code: string; discountCents: number; labelNl: string; labelDe: string; isPreview?: boolean }
        | { valid: false; reason: string; minOrderCents?: number };
      if (!res.ok || !data.valid) {
        setVoucher(null);
        const reason = !data.valid ? data.reason : "invalid";
        if (reason === "min_order" && !data.valid && data.minOrderCents) {
          setVoucherError(
            isDe
              ? `Mindestbestellwert: ${formatMoney(data.minOrderCents, locale)}.`
              : `Minimale bestelwaarde: ${formatMoney(data.minOrderCents, locale)}.`,
          );
        } else if (reason === "expired") {
          setVoucherError(isDe ? "Dieser Code ist abgelaufen." : "Deze code is verlopen.");
        } else if (reason === "disabled") {
          setVoucherError(
            isDe ? "Gutscheincodes werden in Kürze freigeschaltet." : "Gutscheincodes worden binnenkort geactiveerd.",
          );
        } else {
          setVoucherError(isDe ? "Code nicht erkannt. Bitte prüfen." : "Code niet herkend. Controleer je invoer.");
        }
        return;
      }
      setVoucher({
        code: data.code,
        discountCents: data.discountCents,
        labelNl: data.labelNl,
        labelDe: data.labelDe,
        isPreview: data.isPreview,
      });
    } catch {
      setVoucherError(isDe ? "Prüfung fehlgeschlagen." : "Controleren mislukt. Probeer het opnieuw.");
    } finally {
      setVoucherBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="cb-card cb-card-glow mx-auto max-w-3xl p-6 sm:p-8" aria-label={t("home.calcTitle")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold tracking-[-0.02em] text-ink">{t("home.calcTitle")}</h3>
            <p className="mt-1 text-sm text-mute">
              {isDe
                ? `Inkl. ${INCLUDED_PAGES} Seiten A4 (90 g/m²), Fensterumschlag & Porto. Danach ${formatMoney(EXTRA_PAGE_CENTS, locale)}/Seite.`
                : `Incl. ${INCLUDED_PAGES} pagina's A4 (90 g/m²), vensterenvelop & porto. Daarna ${formatMoney(EXTRA_PAGE_CENTS, locale)}/pagina.`}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Mail className="size-3.5" aria-hidden />
            {isDe ? "DIN 5008 + Falzmarken" : "DIN 5008 + vouwlijnen"}
          </span>
        </div>

        {/* 1. Verzendwijze */}
        <div className="mt-6">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-faint">
            {isDe ? "1. Versandart" : "1. Verzending"}
          </p>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("home.calcTitle")}>
            {(
              [
                {
                  key: "standard" as const,
                  title: t("home.calcStandard"),
                  note: isDe ? "1–3 Werktage · Deutsche Post" : "1–3 werkdagen · Deutsche Post",
                },
                {
                  key: "registered" as const,
                  title: isDe ? "Einschreiben (Einwurf)" : "Aangetekend (Einschreiben)",
                  note: isDe ? "Mit Sendungsnummer & Zustellnachweis" : "Met track & trace & afleverbewijs",
                },
              ] as const
            ).map((option) => {
              const active = method === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setMethod(option.key)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-brand-600 bg-brand-50 shadow-[0_10px_24px_-16px_#6f42ec88]"
                      : "border-line-strong bg-white hover:border-brand-300"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{option.title}</span>
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                        active ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong bg-white"
                      }`}
                      aria-hidden="true"
                    >
                      {active && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-mute">{option.note}</span>
                  <span className="mt-2 block text-base font-semibold tabular-nums text-ink">
                    {formatMoney(SHIPPING_PRICES_CENTS[option.key], locale)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Envelopkeuze (standaard kleine vensterenvelop DIN lang!) */}
        <div className="mt-6">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-faint">
              {isDe ? "2. Umschlag (Fenster)" : "2. Envelop (venster)"}
            </p>
            {forcedC4 && (
              <span className="text-[11px] font-semibold text-brand-700">
                {isDe ? "Ab 6 Seiten automatisch C4 ungefaltet" : "Vanaf 6 pagina's automatisch C4 ongevouwen"}
              </span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={isDe ? "Umschlag" : "Envelop"}>
            {(
              [
                {
                  key: "dl_window" as const,
                  title: isDe ? "DIN lang Fensterumschlag" : "Kleine vensterenvelop (DIN lang)",
                  badge: isDe ? "Standard" : "Standaard",
                  note: isDe ? "110 × 220 mm · 3-fach gefaltet (1–5 Blatt)" : "110 × 220 mm · gevouwen (1–5 vellen)",
                },
                {
                  key: "c4_window" as const,
                  title: isDe ? "C4 A4-Fensterumschlag" : "A4 vensterenvelop (C4)",
                  badge: null,
                  note: isDe ? "229 × 324 mm · ungefaltet für Verträge" : "229 × 324 mm · ongevouwen voor contracten",
                },
              ] as const
            ).map((option) => {
              const active = effectiveEnvelope === option.key;
              const disabled = forcedC4 && option.key === "dl_window";
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  disabled={disabled}
                  aria-checked={active}
                  onClick={() => setEnvelopeChoice(option.key)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-brand-600 bg-brand-50 shadow-[0_10px_24px_-16px_#6f42ec88]"
                      : disabled
                        ? "cursor-not-allowed border-line bg-paper opacity-55"
                        : "border-line-strong bg-white hover:border-brand-300"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
                      {option.title}
                      {option.badge && (
                        <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-mint-deep">
                          {option.badge}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-2">
                      {ENVELOPE_PRICES_CENTS[option.key] === 0
                        ? isDe
                          ? "Inklusive"
                          : "Inbegrepen"
                        : `+ ${formatMoney(ENVELOPE_PRICES_CENTS[option.key], locale)}`}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs text-mute">{option.note}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Pagina's, kleur & bestemming */}
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line-strong bg-white p-3.5">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
              {isDe ? "Seiten" : "Pagina's"}
            </span>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label={isDe ? "Weniger Seiten" : "Minder pagina's"}
                onClick={() => setPages((p) => Math.max(1, p - 1))}
                disabled={pages <= 1}
                className="grid size-8 place-items-center rounded-full border border-line-strong bg-paper text-ink transition hover:border-ink disabled:opacity-40"
              >
                <Minus className="size-3.5" aria-hidden />
              </button>
              <span className="text-base font-bold tabular-nums text-ink">{pages}</span>
              <button
                type="button"
                aria-label={isDe ? "Mehr Seiten" : "Meer pagina's"}
                onClick={() => setPages((p) => Math.min(MAX_CALCULATOR_PAGES, p + 1))}
                disabled={pages >= MAX_CALCULATOR_PAGES}
                className="grid size-8 place-items-center rounded-full border border-line-strong bg-paper text-ink transition hover:border-ink disabled:opacity-40"
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-line-strong bg-white p-3.5">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
              {isDe ? "Druckfarbe" : "Printkleur"}
            </span>
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-paper p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPrintMode("bw")}
                className={`rounded-lg py-1.5 transition ${printMode === "bw" ? "bg-white text-ink shadow-xs" : "text-mute"}`}
              >
                {isDe ? "S/W" : "Zwart-wit"}
              </button>
              <button
                type="button"
                onClick={() => setPrintMode("color")}
                className={`rounded-lg py-1.5 transition ${printMode === "color" ? "bg-white text-ink shadow-xs" : "text-mute"}`}
              >
                {isDe ? "Farbe" : "Kleur"}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-line-strong bg-white p-3.5">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">
              {isDe ? "Ziel (MVP)" : "Bestemming (MVP)"}
            </span>
            <div className="mt-2 space-y-1.5 text-xs font-semibold">
              <div className="rounded-lg bg-brand-50 px-2.5 py-1.5 text-brand-700">
                {isDe ? "Deutschland (DE→DE / NL→DE)" : "Duitsland (DE→DE / NL→DE)"}
              </div>
              <Link
                href="/roadmap#intl_shipping"
                className="flex items-center justify-between gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1 text-[11px] text-mute hover:text-ink"
              >
                <span>{isDe ? "Weitere Länder" : "Andere landen"}</span>
                <RoadmapBadge feature="intl_shipping" locale={isDe ? "de" : "nl"} />
              </Link>
            </div>
          </div>
        </div>

        {/* Gutscheincode / Referral / Guthaben */}
        <div className="mt-5">
          {!showVoucher && !voucher ? (
            <button
              type="button"
              onClick={() => setShowVoucher(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 transition hover:text-brand-600"
            >
              <Tag className="size-3.5" aria-hidden />
              {isDe ? "Gutschein-, Empfehlungs- oder Guthabencode einlösen" : "Heb je een Gutscheincode, referral of tegoedcode?"}
            </button>
          ) : voucher ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
              <span className="inline-flex items-center gap-2 font-semibold">
                <Check className="size-4 text-emerald-700" aria-hidden />
                {voucher.code} · {isDe ? voucher.labelDe : voucher.labelNl} (−{formatMoney(breakdown.discountCents, locale)})
              </span>
              <button
                type="button"
                aria-label={isDe ? "Code entfernen" : "Code verwijderen"}
                onClick={() => {
                  setVoucher(null);
                  setVoucherInput("");
                }}
                className="rounded-full p-1 hover:bg-emerald-100"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
          ) : (
            <form onSubmit={applyVoucher} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={voucherInput}
                onChange={(e) => {
                  setVoucherInput(e.target.value.toUpperCase());
                  setVoucherError(null);
                }}
                placeholder={isDe ? "z. B. WELKOM10 oder VRIEND250" : "bijv. WELKOM10 of VRIEND250"}
                className="h-10 flex-1 rounded-full border border-line-strong bg-white px-4 text-sm text-ink outline-none focus:border-brand-600"
              />
              <button
                type="submit"
                disabled={voucherBusy || !voucherInput.trim()}
                className="h-10 rounded-full border border-line-strong bg-paper px-5 text-xs font-bold text-ink transition hover:border-ink disabled:opacity-50"
              >
                {voucherBusy ? "…" : isDe ? "Einlösen" : "Toepassen"}
              </button>
            </form>
          )}
          {voucherError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
              {voucherError}
            </p>
          )}
        </div>

        {/* Live kostenoverzicht */}
        <div className="mt-6 rounded-2xl bg-canvas px-5 py-4">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
            <span>
              {isDe ? "Basis" : "Basis"}: {formatMoney(breakdown.baseCents, locale)}
            </span>
            {breakdown.extraPagesCents > 0 && (
              <span>
                +{breakdown.extraPages} {isDe ? "Seiten" : "p."}: {formatMoney(breakdown.extraPagesCents, locale)}
              </span>
            )}
            {breakdown.colorCents > 0 && (
              <span>
                {isDe ? "Farbdruck" : "Kleur"} ({formatMoney(COLOR_PER_PAGE_CENTS, locale)}/p.):{" "}
                {formatMoney(breakdown.colorCents, locale)}
              </span>
            )}
            {breakdown.envelopeCents > 0 && (
              <span>
                C4: +{formatMoney(breakdown.envelopeCents, locale)}
              </span>
            )}
            {breakdown.discountCents > 0 && (
              <span className="font-semibold text-emerald-700">
                {isDe ? "Rabatt" : "Korting"}: −{formatMoney(breakdown.discountCents, locale)}
              </span>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between gap-4 border-t border-line pt-3">
            <span className="text-sm font-medium text-ink-2">
              {t("home.calcTotal")}
              <span className="block text-xs font-normal text-mute">{t("landing.vat")}</span>
            </span>
            <span className="text-right">
              <span className="block text-[2rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
                {formatMoney(breakdown.totalCents, locale)}
              </span>
              <span className="mt-1 block text-xs text-mute">{t("home.calcPerLetter")}</span>
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <Link
            href="/start"
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-graphite px-6 text-sm font-semibold text-white shadow-[0_12px_26px_-14px_#16151a99] transition hover:-translate-y-px hover:bg-[#2b2a32]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {t("home.ctaStart")}
          </Link>
          <p className="text-xs text-mute">
            {isDe
              ? "Inkl. Abholung in Deutschland – deshalb günstiger als internationaler Versand."
              : "Incl. ophaling in Duitsland — daarom goedkoper dan internationaal verzenden."}
          </p>
          <PickupNotice />
        </div>
      </div>

      {/* Staffel / Guthabenpakketten + Referral */}
      <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-3">
        {LETTER_BUNDLES.map((bundle) => (
          <Link
            key={bundle.id}
            href="/checkout#pro"
            className="cb-card flex flex-col justify-between !rounded-[1.2rem] p-4 transition hover:-translate-y-px hover:border-brand-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">
                {bundle.letters} {isDe ? "Briefe Guthaben" : "brieven tegoed"}
              </span>
              <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-bold text-mint-deep">
                −{bundle.savingsPercent}%
              </span>
            </div>
            <p className="mt-2 text-lg font-bold tabular-nums text-ink">
              {formatMoney(bundle.priceCents, locale)}
            </p>
            <p className="text-[11px] text-mute">
              {formatMoney(bundle.perLetterCents, locale)} / {isDe ? "Brief" : "brief"} ·{" "}
              {isDe ? "ohne Ablauf" : "onbeperkt geldig"}
            </p>
          </Link>
        ))}

        <div className="cb-card flex flex-col justify-between !rounded-[1.2rem] border-brand-200 bg-brand-50/70 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-700">
            <Gift className="size-3.5" aria-hidden />
            {isDe ? "Freunde werben" : "Referral-tegoed"}
          </div>
          <p className="mt-2 text-lg font-bold tabular-nums text-ink">
            {formatMoney(REFERRAL_CREDIT_CENTS, locale)}
          </p>
          <p className="inline-flex items-center gap-1 text-[11px] text-mute">
            <Sparkles className="size-3 text-brand-600" aria-hidden />
            {isDe ? "Für dich & deine Freunde" : "Voor jou én je vrienden"}
          </p>
        </div>
      </div>
    </div>
  );
}
