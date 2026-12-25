"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/provider";
import { Button } from "@/components/ui";
import { readConsent, saveConsent, subscribeConsent } from "@/lib/consent";

function hasDecisionSnapshot(): boolean {
  return readConsent() !== null;
}

/**
 * Granular, rejectable DSGVO/TTDSG cookie notice.
 * Analytics and marketing remain strictly OFF until explicit opt-in.
 */
export function CookieNotice({ inline = false }: { inline?: boolean } = {}) {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const decided = useSyncExternalStore(subscribeConsent, hasDecisionSnapshot, () => true);

  if (decided) return null;

  return (
    <aside
      role="region"
      aria-label={isDe ? "Cookie-Einstellungen" : "Cookie-instellingen"}
      className={
        inline
          ? "mx-auto mt-3 w-full max-w-2xl rounded-2xl border border-line bg-white/95 p-4 shadow-[0_18px_60px_-30px_rgba(21,31,61,0.28)] backdrop-blur sm:p-5"
          : "fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-2xl rounded-2xl border border-line bg-white/95 p-4 shadow-[0_18px_60px_-30px_rgba(21,31,61,0.45)] backdrop-blur sm:inset-x-6 sm:p-5"
      }
    >
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-mute">
        {isDe ? "Privatsphäre & Cookies" : "Privacy & cookies"}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
        {isDe
          ? "Wir nutzen nur technisch notwendige Cookies für Anmeldung und Sprache. Optionale Analyse- oder Marketing-Ereignisse bleiben aus, bis Sie ausdrücklich zustimmen."
          : "We gebruiken alleen technisch noodzakelijke cookies voor inloggen en taal. Optionele analytics of marketing blijven uit tot je expliciet toestemt."}{" "}
        <Link href="/cookie-einstellungen" className="font-semibold text-accent underline underline-offset-2">
          {isDe ? "Einstellungen" : "Instellingen"}
        </Link>
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => saveConsent({ analytics: false, marketing: false })}
        >
          {isDe ? "Alle ablehnen" : "Alles weigeren"}
        </Button>
        <Link
          href="/cookie-einstellungen"
          className="inline-flex min-h-9 items-center justify-center rounded-full border border-line-strong bg-paper px-3.5 text-[13px] font-semibold text-ink transition hover:border-ink"
        >
          {isDe ? "Anpassen" : "Aanpassen"}
        </Link>
        <Button
          size="sm"
          variant="primary"
          onClick={() => saveConsent({ analytics: true, marketing: true })}
        >
          {isDe ? "Alle akzeptieren" : "Alles accepteren"}
        </Button>
      </div>
    </aside>
  );
}
