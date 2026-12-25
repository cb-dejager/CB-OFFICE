"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui";

export type LegalLocale = "de" | "nl" | "en";

const LEGAL_LINKS: Array<{ href: string; label: Record<LegalLocale, string> }> = [
  { href: "/impressum", label: { de: "Impressum", nl: "Impressum / Colofon", en: "Imprint" } },
  { href: "/datenschutz", label: { de: "Datenschutz", nl: "Privacy (DSGVO)", en: "Privacy Policy" } },
  { href: "/agb", label: { de: "AGB", nl: "Algemene voorwaarden", en: "Terms (AGB)" } },
  { href: "/widerrufsrecht", label: { de: "Widerrufsrecht", nl: "Herroepingsrecht", en: "Withdrawal" } },
  { href: "/cookie-einstellungen", label: { de: "Cookies", nl: "Cookie-instellingen", en: "Cookies" } },
  { href: "/barrierefreiheit", label: { de: "Barrierefreiheit", nl: "Toegankelijkheid", en: "Accessibility" } },
  { href: "/support", label: { de: "Support", nl: "Support", en: "Support" } },
];

export function LegalPageShell({
  initialLocale = "de",
  eyebrow,
  title,
  subtitle,
  children,
}: {
  initialLocale?: LegalLocale;
  eyebrow: string;
  title: Record<LegalLocale, string>;
  subtitle: Record<LegalLocale, string>;
  children: (locale: LegalLocale) => ReactNode;
}) {
  const [locale, setLocale] = useState<LegalLocale>(initialLocale);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:py-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute transition hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {locale === "de" ? "Zurück zur Startseite" : locale === "nl" ? "Terug naar home" : "Back to home"}
        </Link>
        <div
          className="inline-flex items-center gap-1 rounded-full border border-line bg-white p-1 text-xs font-bold"
          role="group"
          aria-label="Language"
        >
          {(["de", "nl", "en"] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLocale(code)}
              aria-pressed={locale === code}
              className={`rounded-full px-3 py-1 uppercase transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                locale === code ? "bg-graphite text-white" : "text-mute hover:text-ink"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
          {title[locale]}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-mute">{subtitle[locale]}</p>
      </div>

      <nav aria-label="Legal navigation" className="flex flex-wrap gap-2">
        {LEGAL_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-2 transition hover:border-ink hover:text-ink"
          >
            {item.label[locale]}
          </Link>
        ))}
      </nav>

      <Card className="space-y-6 p-6 sm:p-8">{children(locale)}</Card>
    </div>
  );
}
