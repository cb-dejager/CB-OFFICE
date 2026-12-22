"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Lightbulb, Mail, Megaphone, ShieldCheck } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { ApiError, api } from "@/lib/api-client";

export function LeadSubscribeForm({ source = "landing" }: { source?: "landing" | "free_tool" }) {
  const { t, locale } = useI18n();
  const [email, setEmail] = useState("");
  const [tipsEmailsEnabled, setTipsEmailsEnabled] = useState(false);
  const [campaignEmailsEnabled, setCampaignEmailsEnabled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<"topics" | "consent" | "service" | "generic" | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!tipsEmailsEnabled && !campaignEmailsEnabled) {
      setError("topics");
      return;
    }
    if (!consent) {
      setError("consent");
      return;
    }

    setSubmitting(true);
    try {
      await api("/api/marketing/subscribe", {
        method: "POST",
        json: {
          email,
          locale,
          source,
          tipsEmailsEnabled,
          campaignEmailsEnabled,
          consent: true,
          honeypot,
        },
      });
      setSent(true);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 503 ? "service" : "generic");
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <Card className="mx-auto w-full max-w-3xl border-[#1d7a5726] bg-linear-to-br from-white via-white to-mint/35 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-mint text-mint-deep">
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-ink">{t("marketing.signupSuccessTitle")}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">{t("marketing.signupSuccessDescription")}</p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-3xl overflow-hidden p-0">
      <div className="grid gap-0 md:grid-cols-[0.9fr_1.1fr]">
        <div className="relative overflow-hidden bg-linear-to-br from-[#f5f3ff] via-white to-[#fff4f7] p-6 sm:p-8">
          <span className="pointer-events-none absolute -right-14 -top-16 size-48 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />
          <div className="relative">
            <span className="grid size-11 place-items-center rounded-2xl bg-white text-accent shadow-sm ring-1 ring-accent/10">
              <Mail className="size-5" aria-hidden="true" />
            </span>
            <h3 className="mt-5 text-xl font-semibold tracking-tight text-ink">{t("marketing.signupTitle")}</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">{t("marketing.signupDescription")}</p>
            <div className="mt-5 space-y-2.5 text-xs font-medium text-ink-2">
              <p className="flex items-center gap-2"><Lightbulb className="size-4 text-accent" aria-hidden="true" />{t("marketing.signupTipsSummary")}</p>
              <p className="flex items-center gap-2"><Megaphone className="size-4 text-accent" aria-hidden="true" />{t("marketing.signupCampaignSummary")}</p>
              <p className="flex items-center gap-2"><ShieldCheck className="size-4 text-mint-deep" aria-hidden="true" />{t("marketing.signupControlSummary")}</p>
            </div>
          </div>
        </div>

        <form onSubmit={(event) => void submit(event)} className="space-y-5 p-6 sm:p-8">
          <Field label={t("marketing.signupEmailLabel")} htmlFor="marketing-email">
            <Input
              id="marketing-email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              maxLength={255}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("marketing.signupEmailPlaceholder")}
              disabled={submitting}
            />
          </Field>

          <fieldset className="space-y-2.5">
            <legend className="mb-2 text-[13.5px] font-semibold text-ink">{t("marketing.signupTopicsLegend")}</legend>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-paper/65 p-3.5 transition hover:border-accent/30">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={tipsEmailsEnabled}
                disabled={submitting}
                onChange={(event) => setTipsEmailsEnabled(event.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{t("marketing.signupTipsTitle")}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-mute">{t("marketing.signupTipsDescription")}</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-paper/65 p-3.5 transition hover:border-accent/30">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={campaignEmailsEnabled}
                disabled={submitting}
                onChange={(event) => setCampaignEmailsEnabled(event.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{t("marketing.signupCampaignTitle")}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-mute">{t("marketing.signupCampaignDescription")}</span>
              </span>
            </label>
            {error === "topics" && <p role="alert" className="text-xs font-medium text-[#b42318]">{t("marketing.signupTopicsError")}</p>}
          </fieldset>

          <div className="space-y-2">
            <label htmlFor="marketing-consent" className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${error === "consent" ? "border-[#dc5a5a] bg-[#fffafa]" : "border-line bg-white"}`}>
              <input
                id="marketing-consent"
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={consent}
                disabled={submitting}
                aria-invalid={error === "consent"}
                aria-describedby={error === "consent" ? "marketing-consent-error" : undefined}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span className="text-xs leading-relaxed text-ink-2">{t("marketing.signupConsent")}</span>
            </label>
            {error === "consent" && <p id="marketing-consent-error" role="alert" className="text-xs font-medium text-[#b42318]">{t("marketing.signupConsentError")}</p>}
            <p className="text-xs leading-relaxed text-mute">
              {t("marketing.signupPrivacyPrefix")} <a href="/juridisch#privacy" className="font-semibold text-accent underline underline-offset-2">{t("marketing.signupPrivacyLink")}</a>.
            </p>
          </div>

          <div className="pointer-events-none absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
            <label htmlFor="marketing-website">Website</label>
            <input
              id="marketing-website"
              name="website"
              type="text"
              autoComplete="off"
              tabIndex={-1}
              value={honeypot}
              onChange={(event) => setHoneypot(event.target.value)}
            />
          </div>

          {error === "service" && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">{t("marketing.signupUnavailable")}</p>}
          {error === "generic" && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">{t("marketing.signupError")}</p>}

          <Button type="submit" loading={submitting} className="w-full" size="md">
            {submitting ? t("marketing.signupWorking") : t("marketing.signupSubmit")}
          </Button>
          <p className="text-center text-[11px] leading-relaxed text-faint">{t("marketing.signupDoubleOptInNote")}</p>
        </form>
      </div>
    </Card>
  );
}
