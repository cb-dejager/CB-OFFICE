"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, LoaderCircle, MailCheck } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { ApiError, api } from "@/lib/api-client";
import type { MarketingTopic } from "@/lib/communication-email";

type Action = "confirm" | "unsubscribe";
type State = "ready" | "working" | "success" | "invalid" | "failed";

export function EmailActionPanel({
  action,
  token,
  topic = null,
}: {
  action: Action;
  token: string;
  topic?: MarketingTopic | null;
}) {
  const { t } = useI18n();
  const validParams = Boolean(token && (action === "confirm" || topic));
  const [state, setState] = useState<State>(validParams ? "ready" : "invalid");

  async function submit() {
    if (!validParams || state === "working" || state === "success" || state === "invalid") return;
    setState("working");
    try {
      if (action === "confirm") {
        await api("/api/marketing/confirm", { method: "POST", json: { token } });
      } else {
        if (!topic) throw new Error("email_topic_missing");
        await api("/api/marketing/unsubscribe", { method: "POST", json: { token, topic } });
      }
      setState("success");
    } catch (cause) {
      const invalidToken = cause instanceof ApiError &&
        (cause.code === "invalid_confirmation_link" || cause.code === "invalid_unsubscribe_link");
      setState(invalidToken ? "invalid" : "failed");
    }
  }

  const title = action === "confirm" ? t("marketing.confirmTitle") : t("marketing.unsubscribeTitle");
  const description = action === "confirm"
    ? t("marketing.confirmDescription")
    : t(topic === "tips" ? "marketing.unsubscribeTipsDescription" : "marketing.unsubscribeCampaignDescription");
  const button = action === "confirm" ? t("marketing.confirmCta") : t("marketing.unsubscribeCta");
  const statusMessage = state === "success"
    ? action === "confirm" ? t("marketing.confirmSuccess") : t("marketing.unsubscribeSuccess")
    : state === "invalid" ? t("marketing.invalidLink")
      : state === "failed" ? t("marketing.requestFailed")
        : description;

  return (
    <Card className="mx-auto w-full max-w-xl space-y-5 p-6 sm:p-8">
      <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-accent">
        {state === "success" ? <CheckCircle2 size={24} aria-hidden /> : <MailCheck size={24} aria-hidden />}
      </span>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p role={state === "invalid" || state === "failed" ? "alert" : "status"} aria-live="polite" className="mt-3 text-sm leading-relaxed text-mute">
          {statusMessage}
        </p>
      </div>
      {state === "success" ? (
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full bg-graphite px-5 text-sm font-semibold text-white transition hover:bg-[#2b2a32]">
          {t("marketing.backHome")}
        </Link>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void submit()} disabled={state === "working" || state === "invalid"}>
            {state === "working" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {state === "working" ? t("marketing.working") : button}
          </Button>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-mute transition hover:bg-paper hover:text-ink">
            {t("marketing.backHome")}
          </Link>
        </div>
      )}
    </Card>
  );
}
