"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Megaphone, RefreshCw, Send, Trash2 } from "lucide-react";
import { Badge, Button, Card, Field, Skeleton, Textarea } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, describeError } from "@/lib/api-client";

type CampaignSummary = {
  id: string;
  titleNl: string;
  titleDe: string;
  createdAt: string;
  total: number;
  pending: number;
  sending: number;
  sent: number;
  skipped: number;
};

type CampaignForm = {
  titleNl: string;
  titleDe: string;
  paragraphsNl: string;
  paragraphsDe: string;
};

const emptyForm: CampaignForm = { titleNl: "", titleDe: "", paragraphsNl: "", paragraphsDe: "" };

function splitParagraphs(value: string): string[] {
  return value.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}

function formFingerprint(input: Omit<CampaignForm, "paragraphsNl" | "paragraphsDe"> & {
  paragraphsNl: string[];
  paragraphsDe: string[];
}): string {
  return JSON.stringify(input);
}

export function MarketingCampaigns() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [form, setForm] = useState<CampaignForm>(emptyForm);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState(false);
  const [requestIdentity, setRequestIdentity] = useState<{ key: string; fingerprint: string } | null>(null);

  const loadCampaigns = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api<{ campaigns: CampaignSummary[] }>("/api/admin/marketing/campaigns", { signal });
      if (signal?.aborted) return;
      setCampaigns(result.campaigns);
      setLoadError(false);
    } catch {
      if (!signal?.aborted) setLoadError(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<{ campaigns: CampaignSummary[] }>("/api/admin/marketing/campaigns", { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setCampaigns(result.campaigns);
        setLoadError(false);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  function setValue<K extends keyof CampaignForm>(key: K, value: CampaignForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setValidationError(false);
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const paragraphsNl = splitParagraphs(form.paragraphsNl);
    const paragraphsDe = splitParagraphs(form.paragraphsDe);
    const fingerprint = formFingerprint({
      titleNl: form.titleNl.trim(),
      titleDe: form.titleDe.trim(),
      paragraphsNl,
      paragraphsDe,
    });
    if (!paragraphsNl.length || !paragraphsDe.length || paragraphsNl.length > 5 || paragraphsDe.length > 5 ||
        paragraphsNl.some((paragraph) => paragraph.length > 1000) || paragraphsDe.some((paragraph) => paragraph.length > 1000) ||
        paragraphsNl.join("").length > 3500 || paragraphsDe.join("").length > 3500) {
      setValidationError(true);
      return;
    }

    const requestKey = requestIdentity?.fingerprint === fingerprint ? requestIdentity.key : window.crypto.randomUUID();
    setRequestIdentity({ key: requestKey, fingerprint });
    setSubmitting(true);
    try {
      const result = await api<{ ok: true; campaignId: string; created: boolean; queued: number }>(
        "/api/admin/marketing/campaigns",
        {
          method: "POST",
          json: { requestKey, titleNl: form.titleNl.trim(), titleDe: form.titleDe.trim(), paragraphsNl, paragraphsDe },
        },
      );
      toast.success(t(result.created ? "adminMarketing.queuedSuccess" : "adminMarketing.alreadyQueued", { count: result.queued }));
      setForm(emptyForm);
      setRequestIdentity(null);
      setValidationError(false);
      setLoading(true);
      await loadCampaigns();
    } catch (error) {
      if (error instanceof ApiError && error.code === "campaign_recipient_limit") {
        toast.error(t("adminMarketing.recipientLimit"));
      } else if (error instanceof ApiError && error.code === "campaign_idempotency_conflict") {
        toast.error(t("adminMarketing.requestConflict"));
      } else {
        toast.error(describeError(error, t));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelCampaign(campaign: CampaignSummary) {
    if (!campaign.pending || cancelingId) return;
    if (!window.confirm(t("adminMarketing.cancelConfirm"))) return;
    setCancelingId(campaign.id);
    try {
      const result = await api<{ ok: true; cancelled: number; inFlight: number }>(
        `/api/admin/marketing/campaigns/${campaign.id}`,
        { method: "DELETE" },
      );
      toast.success(t("adminMarketing.cancelled", { count: result.cancelled, inFlight: result.inFlight }));
      setLoading(true);
      await loadCampaigns();
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setCancelingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">{t("adminMarketing.eyebrow")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">{t("adminMarketing.title")}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">{t("adminMarketing.description")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { setLoading(true); void loadCampaigns(); }} loading={loading}>
          {!loading && <RefreshCw className="size-4" aria-hidden />}{t("adminMarketing.refresh")}
        </Button>
      </div>

      <Card className="space-y-5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-accent">
            <Megaphone className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">{t("adminMarketing.createTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-mute">{t("adminMarketing.createDescription")}</p>
          </div>
        </div>

        <form onSubmit={(event) => void createCampaign(event)} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t("adminMarketing.titleNl")} htmlFor="campaign-title-nl">
              <Textarea id="campaign-title-nl" rows={2} maxLength={140} required value={form.titleNl}
                onChange={(event) => setValue("titleNl", event.target.value)} disabled={submitting} />
            </Field>
            <Field label={t("adminMarketing.titleDe")} htmlFor="campaign-title-de">
              <Textarea id="campaign-title-de" rows={2} maxLength={140} required value={form.titleDe}
                onChange={(event) => setValue("titleDe", event.target.value)} disabled={submitting} />
            </Field>
            <Field label={t("adminMarketing.bodyNl")} htmlFor="campaign-body-nl" hint={t("adminMarketing.paragraphHint")}>
              <Textarea id="campaign-body-nl" rows={6} maxLength={5000} required value={form.paragraphsNl}
                onChange={(event) => setValue("paragraphsNl", event.target.value)} disabled={submitting} />
            </Field>
            <Field label={t("adminMarketing.bodyDe")} htmlFor="campaign-body-de" hint={t("adminMarketing.paragraphHint")}>
              <Textarea id="campaign-body-de" rows={6} maxLength={5000} required value={form.paragraphsDe}
                onChange={(event) => setValue("paragraphsDe", event.target.value)} disabled={submitting} />
            </Field>
          </div>
          {validationError && <p role="alert" className="text-sm font-medium text-[#b42318]">{t("adminMarketing.contentError")}</p>}
          <div className="flex flex-col justify-between gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
            <p className="max-w-2xl text-xs leading-relaxed text-mute">{t("adminMarketing.consentNote")}</p>
            <Button type="submit" loading={submitting} disabled={submitting} icon={!submitting ? <Send className="size-4" aria-hidden /> : undefined}>
              {submitting ? t("adminMarketing.queuing") : t("adminMarketing.enqueue")}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex flex-col justify-between gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <h2 className="text-base font-semibold text-ink">{t("adminMarketing.history")}</h2>
            <p className="mt-1 text-xs text-mute">{t("adminMarketing.historyNote")}</p>
          </div>
          <Badge tone="neutral">{campaigns.length}</Badge>
        </div>
        {loading ? (
          <div className="space-y-3 p-5" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        ) : loadError ? (
          <div role="alert" className="p-5 text-sm text-mute">{t("adminMarketing.loadError")}</div>
        ) : campaigns.length === 0 ? (
          <div className="p-5 text-sm text-mute">{t("adminMarketing.empty")}</div>
        ) : (
          <ul className="divide-y divide-line">
            {campaigns.map((campaign) => (
              <li key={campaign.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-ink">{locale === "de" ? campaign.titleDe : campaign.titleNl}</h3>
                  <p className="mt-1 text-xs text-mute">{new Date(campaign.createdAt).toLocaleDateString(locale)} · {t("adminMarketing.total", { count: campaign.total })}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone="warning">{t("adminMarketing.pending", { count: campaign.pending })}</Badge>
                    <Badge tone="info">{t("adminMarketing.sending", { count: campaign.sending })}</Badge>
                    <Badge tone="success">{t("adminMarketing.sent", { count: campaign.sent })}</Badge>
                    <Badge tone="neutral">{t("adminMarketing.skipped", { count: campaign.skipped })}</Badge>
                  </div>
                </div>
                <Button size="sm" variant="danger" disabled={!campaign.pending || cancelingId !== null}
                  loading={cancelingId === campaign.id} onClick={() => void cancelCampaign(campaign)}>
                  {cancelingId === campaign.id ? t("adminMarketing.cancelling") : t("adminMarketing.cancel")}
                  {cancelingId !== campaign.id && <Trash2 className="size-4" aria-hidden />}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
