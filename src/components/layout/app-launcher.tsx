"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Car,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  Mailbox,
  PackageCheck,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { RoadmapBadge } from "@/components/ui/roadmap-badge";

/**
 * Compact 4-squares CollaBrains app launcher popover (keeps mobile headers calm
 * and establishes the shared suite shell for PostAI, Portal, and Web Studio).
 */
export function AppLauncher({ signedIn }: { signedIn: boolean }) {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const apps = [
    {
      href: "/start",
      icon: Send,
      label: "PostAI",
      note: isDe ? "Druck & Versand" : "Print & verzending",
      active: true,
    },
    {
      href: signedIn ? "/mijn-post" : "/login",
      icon: Mailbox,
      label: isDe ? "Meine Post" : "Mijn post",
      note: isDe ? "Entwürfe & Archiv" : "Concepten & archief",
      active: false,
    },
    {
      href: "/bestellingen",
      icon: PackageCheck,
      label: isDe ? "Sendungen" : "Bestellingen",
      note: isDe ? "Track & Trace" : "Volgen & facturen",
      active: false,
    },
    {
      href: "/portal",
      icon: ShieldCheck,
      label: "Portal",
      note: isDe ? "Kundenbereich" : "Klantportaal",
      active: false,
    },
  ] as const;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={isDe ? "CollaBrains-Apps öffnen" : "Open CollaBrains-apps"}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={`grid size-10 place-items-center rounded-full border bg-white text-ink transition hover:border-ink ${
          open ? "border-brand-600 text-brand-700 ring-2 ring-brand-200/70" : "border-line-strong"
        }`}
      >
        <LayoutGrid className="size-[18px]" aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-modal-in absolute right-0 top-full z-50 mt-2.5 w-[min(19.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-[1.35rem] border border-line bg-white shadow-[0_24px_60px_-24px_#16151a55]"
        >
          <div className="border-b border-line px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
              CollaBrains Suite
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-2.5">
            {apps.map((app) => {
              const Icon = app.icon;
              return (
                <Link
                  key={app.label}
                  href={app.href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={`flex flex-col gap-1.5 rounded-2xl p-3 transition hover:bg-brand-50/70 ${
                    app.active ? "bg-brand-50/60 ring-1 ring-brand-200/70" : "bg-canvas/50"
                  }`}
                >
                  <span
                    className={`grid size-8 place-items-center rounded-xl ${
                      app.active ? "bg-brand-600 text-white" : "bg-white text-ink shadow-xs ring-1 ring-line"
                    }`}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-xs font-bold text-ink">{app.label}</span>
                    <span className="block text-[11px] leading-tight text-mute">{app.note}</span>
                  </span>
                </Link>
              );
            })}
          </div>

          <Link
            href="/voertuigen"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mx-2.5 mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas/50 px-3 py-2 text-xs font-semibold text-ink transition hover:bg-brand-50/70"
          >
            <span className="inline-flex items-center gap-2">
              <Car className="size-3.5 text-brand-600" aria-hidden />
              {isDe ? "Fahrzeuge & APK (RDW)" : "Voertuigen & APK (RDW)"}
            </span>
            <RoadmapBadge feature="rdw_vehicle" locale={isDe ? "de" : "nl"} />
          </Link>

          <Link
            href="/roadmap#web_studio"
            onClick={() => setOpen(false)}
            className="mx-2.5 mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-dashed border-line-strong bg-paper px-3 py-2 transition hover:border-brand-300"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2">
              <Globe className="size-3.5 text-brand-600" aria-hidden />
              Web Studio
            </span>
            <RoadmapBadge feature="web_studio" locale={isDe ? "de" : "nl"} />
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line bg-canvas/70 px-3.5 py-2.5 text-[11px] text-mute">
            <span className="inline-flex items-center gap-1 font-medium text-ink-2">
              <KeyRound className="size-3 text-emerald-700" aria-hidden />
              {isDe ? "Gesichert" : "Beveiligd"}
            </span>
            <div className="flex items-center gap-3 font-semibold">
              <Link
                href="/support"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 hover:text-brand-700"
              >
                <HelpCircle className="size-3" aria-hidden />
                Support
              </Link>
              <a
                href="https://collabrains.nl"
                target="_blank"
                rel="noreferrer"
                className="hover:text-brand-700"
              >
                collabrains.nl
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
