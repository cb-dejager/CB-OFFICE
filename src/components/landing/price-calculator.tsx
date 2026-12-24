"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Send } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { SHIPPING_PRICES_CENTS, formatMoney } from "@/lib/pricing";

type Method = "standard" | "registered";

/** Interactive price check for the landing page, wired to the real shipping prices. */
export function PriceCalculator() {
  const { t, locale } = useI18n();
  const [method, setMethod] = useState<Method>("standard");
  const total = formatMoney(SHIPPING_PRICES_CENTS[method], locale);

  const options: Array<{ key: Method; title: "home.calcStandard" | "home.calcRegistered"; note: "home.calcStandardNote" | "home.calcRegisteredNote" }> = [
    { key: "standard", title: "home.calcStandard", note: "home.calcStandardNote" },
    { key: "registered", title: "home.calcRegistered", note: "home.calcRegisteredNote" },
  ];

  return (
    <div className="cb-card cb-card-glow mx-auto max-w-xl p-6 sm:p-8" aria-label={t("home.calcTitle")}>
      <h3 className="text-lg font-semibold tracking-[-0.015em] text-ink">{t("home.calcTitle")}</h3>
      <p className="mt-1.5 text-sm text-mute">{t("home.calcText")}</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("home.calcTitle")}>
        {options.map((option) => {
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
                <span className="text-sm font-semibold text-ink">{t(option.title)}</span>
                <span
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                    active ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong bg-white"
                  }`}
                  aria-hidden="true"
                >
                  {active && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
              </span>
              <span className="mt-1 block text-xs text-mute">{t(option.note)}</span>
              <span className="mt-2 block text-base font-semibold tabular-nums text-ink">
                {formatMoney(SHIPPING_PRICES_CENTS[option.key], locale)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex items-center justify-between rounded-2xl bg-canvas px-5 py-4">
        <span className="text-sm font-medium text-ink-2">
          {t("home.calcTotal")}
          <span className="block text-xs font-normal text-mute">{t("landing.vat")}</span>
        </span>
        <span className="text-right">
          <span className="block text-[1.9rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">{total}</span>
          <span className="mt-1 block text-xs text-mute">{t("home.calcPerLetter")}</span>
        </span>
      </div>

      <div className="mt-5 flex flex-col items-center gap-3">
        <Link
          href={method === "registered" ? "/generator?shipping=registered" : "/start"}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-graphite px-6 text-sm font-semibold text-white shadow-[0_12px_26px_-14px_#16151a99] transition hover:-translate-y-px hover:bg-[#2b2a32]"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {t("home.ctaStart")}
        </Link>
        <p className="text-xs text-mute">{t("home.calcNote")}</p>
      </div>
    </div>
  );
}
