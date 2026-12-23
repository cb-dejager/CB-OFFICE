"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FileText, Mail, PenLine } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { LetterGenerator } from "./letter-generator";
import { FormFiller } from "./form-filler";
import { AiAvailabilityNotice } from "@/components/layout/ai-availability-notice";

export function GeneratorTabs({
  initialContactId,
  initialProfileId,
}: {
  initialContactId?: string;
  initialProfileId?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("mode");
  const task = requested === "form" ? "form" : params.get("intent") === "write" ? "write" : "reply";

  function setTask(next: "reply" | "write" | "form") {
    const nextParams = new URLSearchParams(params.toString());
    nextParams.set("mode", next === "form" ? "form" : "letter");
    if (next === "form") nextParams.delete("intent");
    else nextParams.set("intent", next);
    router.replace(`/generator?${nextParams.toString()}`);
  }

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label={t("nav.generator")} className="grid w-full max-w-2xl grid-cols-3 gap-1 rounded-2xl border border-line bg-white p-1 text-sm font-semibold shadow-sm">
        {(
          [
            { key: "reply", label: t("form.tabLetter"), icon: Mail },
            { key: "write", label: t("form.tabWrite"), icon: PenLine },
            { key: "form", label: t("form.tabForm"), icon: FileText },
          ] as const
        ).map((tab) => {
          const active = task === tab.key;
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTask(tab.key)}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-center text-[13px] leading-tight transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:flex-row sm:gap-2 sm:px-4 sm:text-sm ${
                active ? "bg-graphite text-white shadow-sm" : "text-slate-600 hover:text-slate-950"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>
      {task !== "write" && <AiAvailabilityNotice />}
      {task === "form" ? (
        <FormFiller initialContactId={initialContactId} initialProfileId={initialProfileId} />
      ) : (
        <LetterGenerator initialContactId={initialContactId} initialProfileId={initialProfileId} intent={task} />
      )}
    </div>
  );
}
