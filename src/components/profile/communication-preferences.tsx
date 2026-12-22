"use client";

import { useEffect, useState } from "react";
import { BellRing, Lightbulb, MailCheck, Megaphone } from "lucide-react";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/provider";
import { useToast } from "@/components/ui/toast";
import { Button, Card } from "@/components/ui";
import { ApiError, api, describeError } from "@/lib/api-client";

type PreferenceKey = "shipmentStatusEmailsEnabled" | "tipsEmailsEnabled" | "campaignEmailsEnabled";
type Preferences = {
  shipmentStatusEmailsEnabled: boolean;
  tipsEmailsEnabled: boolean;
  campaignEmailsEnabled: boolean;
  marketingPreferencesRevision: number;
};

const initialPreferences: Preferences = {
  shipmentStatusEmailsEnabled: true,
  tipsEmailsEnabled: false,
  campaignEmailsEnabled: false,
  marketingPreferencesRevision: 1,
};

const choices: Array<{
  key: PreferenceKey;
  title: MessageKey;
  description: MessageKey;
  icon: typeof BellRing;
}> = [
  {
    key: "shipmentStatusEmailsEnabled",
    title: "emailPrefs.shipmentTitle",
    description: "emailPrefs.shipmentDescription",
    icon: MailCheck,
  },
  {
    key: "tipsEmailsEnabled",
    title: "emailPrefs.tipsTitle",
    description: "emailPrefs.tipsDescription",
    icon: Lightbulb,
  },
  {
    key: "campaignEmailsEnabled",
    title: "emailPrefs.campaignTitle",
    description: "emailPrefs.campaignDescription",
    icon: Megaphone,
  },
];

function equalPreferences(a: Preferences, b: Preferences): boolean {
  return a.shipmentStatusEmailsEnabled === b.shipmentStatusEmailsEnabled &&
    a.tipsEmailsEnabled === b.tipsEmailsEnabled &&
    a.campaignEmailsEnabled === b.campaignEmailsEnabled;
}

export function CommunicationPreferences({ disabled = false }: { disabled?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const [draft, setDraft] = useState<Preferences>(initialPreferences);
  const [saved, setSaved] = useState<Preferences>(initialPreferences);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<Preferences>("/api/account/email-preferences", { signal: controller.signal })
      .then((preferences) => {
        if (controller.signal.aborted) return;
        setDraft(preferences);
        setSaved(preferences);
        setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, []);

  async function save() {
    setSaving(true);
    try {
      const preferences = await api<Preferences>("/api/account/email-preferences", {
        method: "PATCH",
        json: draft,
      });
      setDraft(preferences);
      setSaved(preferences);
      toast.success(t("emailPrefs.saved"));
    } catch (error) {
      if (error instanceof ApiError && error.code === "preferences_changed") {
        try {
          const current = await api<Preferences>("/api/account/email-preferences");
          setDraft(current);
          setSaved(current);
          toast.error(t("emailPrefs.changedElsewhere"));
        } catch (refreshError) {
          toast.error(describeError(refreshError, t));
        }
      } else {
        toast.error(describeError(error, t));
      }
    } finally {
      setSaving(false);
    }
  }

  const hasChanges = !equalPreferences(draft, saved);
  const marketingSelected = draft.tipsEmailsEnabled || draft.campaignEmailsEnabled;

  return (
    <Card className="space-y-5 p-5 sm:p-6" aria-busy={state === "loading" || saving}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-accent">
          <BellRing className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{t("emailPrefs.title")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-mute">{t("emailPrefs.description")}</p>
        </div>
      </div>

      {state === "error" ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          {t("emailPrefs.loadError")}
        </p>
      ) : (
        <div className="space-y-3" aria-label={t("emailPrefs.title")}>
          {choices.map(({ key, title, description, icon: Icon }) => (
            <label
              key={key}
              htmlFor={`email-preference-${key}`}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-paper/70 p-4 transition hover:border-accent/30 ${disabled || state === "loading" ? "cursor-not-allowed opacity-65" : ""}`}
            >
              <input
                id={`email-preference-${key}`}
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={draft[key]}
                disabled={disabled || state !== "ready" || saving}
                onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  {t(title)}
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-mute">{t(description)}</span>
              </span>
            </label>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-xl text-xs leading-relaxed text-faint">
          {disabled ? t("emailPrefs.demoNote") : marketingSelected ? t("emailPrefs.marketingConsent") : t("emailPrefs.transactionalNote")}
        </p>
        <Button
          size="sm"
          variant="outline"
          loading={saving}
          disabled={disabled || state !== "ready" || !hasChanges || saving}
          onClick={() => void save()}
        >
          {t("emailPrefs.save")}
        </Button>
      </div>
    </Card>
  );
}
