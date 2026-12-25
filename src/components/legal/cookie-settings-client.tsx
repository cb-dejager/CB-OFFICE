"use client";

import { useState, useSyncExternalStore } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { readConsent, saveConsent, subscribeConsent } from "@/lib/consent";
import type { LegalLocale } from "./legal-shell";

function getClientSnapshot(): string {
  const c = readConsent();
  return c ? `${c.analytics ? 1 : 0}:${c.marketing ? 1 : 0}:${c.updatedAt}` : "none";
}

export function CookieSettingsClient({ locale }: { locale: LegalLocale }) {
  const snap = useSyncExternalStore(subscribeConsent, getClientSnapshot, () => "ssr");
  const initialAnalytics = snap.startsWith("1:");
  const initialMarketing = snap.includes(":1:");
  const [analytics, setAnalytics] = useState(initialAnalytics);
  const [marketing, setMarketing] = useState(initialMarketing);
  const [saved, setSaved] = useState(false);

  const copy = {
    de: {
      necessaryTitle: "Notwendige Cookies / Speicher",
      necessaryDesc: "Erforderlich für Anmeldung (httpOnly-Session), CSRF-Schutz und Spracheinstellung. Nicht abwählbar.",
      analyticsTitle: "Reichweitenmessung (Analytics)",
      analyticsDesc: "Opt-in: Erst nach Ihrer Zustimmung werden anonyme Nutzungsereignisse (z. B. Klick auf Versandhilfe) ausgelöst.",
      marketingTitle: "Marketing",
      marketingDesc: "Opt-in: Derzeit sind keine externen Marketing-Tracker eingebunden.",
      reject: "Alle ablehnen",
      save: "Auswahl speichern",
      accept: "Alle akzeptieren",
      savedMsg: "Ihre Cookie-Einstellungen wurden gespeichert.",
      active: "Immer aktiv",
    },
    nl: {
      necessaryTitle: "Noodzakelijke cookies / opslag",
      necessaryDesc: "Nodig voor inloggen (httpOnly-sessie), CSRF-beveiliging en taalkeuze. Altijd actief.",
      analyticsTitle: "Analytics",
      analyticsDesc: "Opt-in: pas na jouw toestemming worden anonieme gebruiksevents (bijv. klik op uitleg) geregistreerd.",
      marketingTitle: "Marketing",
      marketingDesc: "Opt-in: momenteel zijn er geen externe marketingtrackers actief.",
      reject: "Alles weigeren",
      save: "Keuze opslaan",
      accept: "Alles accepteren",
      savedMsg: "Je cookie-instellingen zijn opgeslagen.",
      active: "Altijd actief",
    },
    en: {
      necessaryTitle: "Necessary cookies / storage",
      necessaryDesc: "Required for login (httpOnly session), CSRF protection and language preference. Always active.",
      analyticsTitle: "Analytics",
      analyticsDesc: "Opt-in: anonymous conversion events fire only after you explicitly opt in.",
      marketingTitle: "Marketing",
      marketingDesc: "Opt-in: no external marketing trackers are currently active.",
      reject: "Reject all",
      save: "Save selection",
      accept: "Accept all",
      savedMsg: "Your cookie preferences have been saved.",
      active: "Always on",
    },
  }[locale];

  function apply(next: { analytics: boolean; marketing: boolean }) {
    setAnalytics(next.analytics);
    setMarketing(next.marketing);
    saveConsent(next);
    setSaved(true);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-paper p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldCheck className="size-4 text-emerald-700" aria-hidden />
              {copy.necessaryTitle}
            </p>
            <p className="mt-1 text-sm text-mute">{copy.necessaryDesc}</p>
          </div>
          <span className="shrink-0 rounded-full bg-mint px-2.5 py-1 text-[11px] font-bold text-mint-deep">
            {copy.active}
          </span>
        </div>
      </div>

      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-line bg-white p-4">
        <div>
          <p className="text-sm font-semibold text-ink">{copy.analyticsTitle}</p>
          <p className="mt-1 text-sm text-mute">{copy.analyticsDesc}</p>
        </div>
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-accent"
          checked={analytics}
          onChange={(e) => {
            setAnalytics(e.target.checked);
            setSaved(false);
          }}
        />
      </label>

      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-line bg-white p-4">
        <div>
          <p className="text-sm font-semibold text-ink">{copy.marketingTitle}</p>
          <p className="mt-1 text-sm text-mute">{copy.marketingDesc}</p>
        </div>
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-accent"
          checked={marketing}
          onChange={(e) => {
            setMarketing(e.target.checked);
            setSaved(false);
          }}
        />
      </label>

      {saved && (
        <p role="status" className="inline-flex items-center gap-2 rounded-xl bg-mint px-3.5 py-2 text-xs font-semibold text-mint-deep">
          <CheckCircle2 className="size-4" aria-hidden />
          {copy.savedMsg}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button type="button" size="sm" variant="outline" onClick={() => apply({ analytics: false, marketing: false })}>
          {copy.reject}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => apply({ analytics, marketing })}>
          {copy.save}
        </Button>
        <Button type="button" size="sm" variant="primary" onClick={() => apply({ analytics: true, marketing: true })}>
          {copy.accept}
        </Button>
      </div>
    </div>
  );
}
