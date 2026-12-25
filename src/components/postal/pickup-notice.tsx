"use client";

import { Clock } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { getNextPickupMoment } from "@/lib/postal/pickup";

/** Displays the next concrete domestic German pickup moment (Europe/Berlin). */
export function PickupNotice({ className = "" }: { className?: string }) {
  const { locale } = useI18n();
  const info = getNextPickupMoment();
  const text = locale === "de" ? info.label.de : info.label.nl;

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900 ${className}`}
    >
      <Clock className="size-3.5 shrink-0 text-emerald-700" aria-hidden />
      <span>{text}</span>
    </div>
  );
}
