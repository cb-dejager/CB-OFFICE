"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/api-client";

/** Tells a user up front, in plain words, that AI help cannot be used right now. */
export function AiAvailabilityNotice() {
  const { t } = useI18n();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<{ ai: boolean }>("/api/readiness", { signal: controller.signal })
      .then((service) => { if (!controller.signal.aborted) setUnavailable(!service.ai); })
      // An unreachable check proves nothing; the action itself reports its own error.
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!unavailable) return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <strong className="block">{t("service.aiTitle")}</strong>
        {t("service.aiText")}{" "}
        <Link href="/generator?mode=letter&intent=write" className="font-semibold underline underline-offset-2">{t("form.tabWrite")}</Link>
      </p>
    </div>
  );
}
