"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, LockKeyhole, Menu, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { AppLauncher } from "@/components/layout/app-launcher";
import { FlagPair } from "@/components/ui/flags";
import { COMPANY_LEGAL } from "@/config/company";
import { api, ApiError, clearFallbackSessionToken, getFallbackSessionToken } from "@/lib/api-client";

const SignedIn = createContext(false);
export const usePublicSession = () => useContext(SignedIn);

/** Official CollaBrains wordmark, paired with the PostAI product tag. */
export function BrandMark({
  className = "", inverted = false, compact = false, showProductTag = true,
}: {
  className?: string;
  inverted?: boolean;
  compact?: boolean;
  showProductTag?: boolean;
}) {
  return (
    <span className={`inline-flex shrink-0 items-center ${compact ? "gap-2" : "gap-2 min-[420px]:gap-3"} ${className}`}>
      <Image
        src={inverted ? "/logo/collabrains-logo-wit.png" : "/logo/collabrains-logo.png"}
        alt="CollaBrains"
        width={130}
        height={52}
        loading="eager"
        fetchPriority={inverted ? undefined : "high"}
        className={`shrink-0 object-contain ${compact ? "h-[34px] w-[84px] sm:h-[38px] sm:w-[94px]" : "h-[34px] w-[84px] min-[420px]:h-[38px] min-[420px]:w-[94px] lg:h-11 lg:w-[108px]"}`}
      />
      {showProductTag && <span className={`inline-flex items-center rounded-full font-extrabold tracking-[-.025em] ${compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs sm:text-[13px]"}
        ${inverted ? "border border-white/20 bg-white/10 text-white" : "border border-accent/15 bg-brand-50 text-accent-deep"}`}>PostAI</span>}
    </span>
  );
}

const nav = [
  { href: "/#hoe-het-werkt", label: "home.navHow" },
  { href: "/#prijzen", label: "home.navPrices" },
  { href: "/#ervaringen", label: "home.navExperiences" },
  { href: "/#faq", label: "home.navFaq" },
] as const;

export function MarketingShell({ children, isLoggedIn }: { children: ReactNode; isLoggedIn: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tabActive, setTabActive] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const signedIn = isLoggedIn || tabActive;
  const accountUrl = signedIn ? "/mijn-post" : "/login";
  const accountLabel = t(signedIn ? "nav.toDashboard" : "nav.login");
  const pdfMailUrl = "/bestellen";
  const pdfMailLabel = t("nav.readyPdf");
  const startUrl = "/start";
  const startLabel = t(signedIn ? "nav.generator" : "nav.startFree");

  useEffect(() => {
    if (isLoggedIn || pathname === "/login" || !getFallbackSessionToken()) return;
    const controller = new AbortController();
    api("/api/auth/me", { signal: controller.signal })
      .then(() => { if (!controller.signal.aborted) setTabActive(true); })
      .catch((error) => {
        if (!controller.signal.aborted && error instanceof ApiError && error.status === 401) clearFallbackSessionToken();
      });
    return () => controller.abort();
  }, [isLoggedIn, pathname]);

  useEffect(() => {
    if (!open) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); menuButton.current?.focus(); }
    }
    function outside(event: PointerEvent) {
      if (!header.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  const links = nav.map(({ href, label }) => (
    <Link key={href} href={href} className="nav-pill-link"
      onClick={() => setOpen(false)}>
      {t(label)}
    </Link>
  ));

  return (
    <SignedIn value={signedIn}>
      <div className="public-shell flex min-h-screen flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-graphite focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Zum Inhalt springen / Skip to content
        </a>
        <header ref={header} className={`site-header-shell sticky top-0 z-40${pathname === "/" ? " site-header-shell--over-dark" : ""}`}>
          <div className="wrap relative">
            <div className="site-header-inner">
              <Link href="/" aria-label="CollaBrains PostAI" className="inline-flex shrink-0 items-center sm:pl-1" onClick={() => setOpen(false)}>
                <BrandMark />
              </Link>
              <nav className="desktop-nav-menu hidden lg:inline-flex" aria-label={t("nav.main")}>{links}</nav>
              <div className="public-controls flex shrink-0 items-center gap-2 sm:gap-2.5">
                <LanguageSwitcher />
                <Link href={accountUrl} className="hidden h-[42px] items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-bold text-ink transition hover:border-ink min-[600px]:inline-flex">
                  <LockKeyhole className="size-[15px] text-accent" aria-hidden />{accountLabel}
                </Link>
                <Link href={pdfMailUrl} className="hidden h-[42px] items-center gap-2 rounded-full bg-graphite px-5 text-[13.5px] font-bold text-white shadow-[0_9px_18px_-12px_#16151a88] transition hover:-translate-y-px hover:bg-[#2b2a32] min-[860px]:inline-flex">
                  {pdfMailLabel}<ArrowRight className="size-4" aria-hidden />
                </Link>
                <AppLauncher signedIn={signedIn} />
                <button type="button" aria-label={t(open ? "nav.closeMenu" : "nav.openMenu")} ref={menuButton} aria-controls="mobile-nav" aria-expanded={open}
                  className="grid size-10 place-items-center rounded-full border border-line-strong bg-white text-ink transition hover:border-ink lg:hidden" onClick={() => setOpen(!open)}>
                  {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
                </button>
              </div>
            </div>
            {open && (
              <nav id="mobile-nav" aria-label={t("nav.main")} className="mobile-nav animate-modal-in absolute top-full z-10 mt-2 grid max-h-[calc(100dvh-6.5rem)] gap-1 overflow-y-auto rounded-[1.35rem] border border-line bg-white p-3 shadow-[0_22px_58px_-22px_#16151a55] lg:hidden">
                {links}
                <Link href="/juridisch#privacy" className="nav-pill-link" onClick={() => setOpen(false)}>{t("footer.privacy")}</Link>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2 border-t border-line pt-3 text-[13px] font-bold">
                  <Link href={accountUrl} onClick={() => setOpen(false)} className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong px-3 text-ink">{accountLabel}</Link>
                  <Link href={startUrl} onClick={() => setOpen(false)} className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-graphite px-3 whitespace-nowrap text-white">{startLabel}</Link>
                </div>
              </nav>
            )}
          </div>
        </header>
        <main id="main-content" className="flex-1">{children}</main>
        <CookieNotice />
        <footer className="site-footer mt-auto">
          <div className="wrap py-10">
            <div className="flex flex-col items-start justify-between gap-6 border-b border-line pb-7 md:flex-row md:items-center">
              <div className="space-y-3">
                <Link className="inline-flex" href="/"><BrandMark /></Link>
                <p className="max-w-md text-sm leading-relaxed text-mute">{t("home.heroText")}</p>
                <p className="text-xs text-faint">
                  {COMPANY_LEGAL.legalName} · {COMPANY_LEGAL.registerCourt} · {COMPANY_LEGAL.registerNumber}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="chip"><FlagPair size="xs" /> · DIN 5008</span>
                <span className="chip">Stripe · iDEAL</span>
                <Link href="/roadmap" className="chip hover:border-ink hover:text-ink">Roadmap</Link>
              </div>
            </div>
            <div className="mt-6 flex flex-col items-start justify-between gap-4 text-[13px] text-mute sm:flex-row sm:items-center">
              <p>© {new Date().getFullYear()} {COMPANY_LEGAL.brandName}</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 font-semibold">
                <Link href="/scanner" className="hover:text-ink">Scanner</Link>
                <Link href="/pakket" className="hover:text-ink">Track &amp; Trace</Link>
                <Link href="/support" className="hover:text-ink">Support</Link>
                <Link href="/impressum" className="hover:text-ink">Impressum</Link>
                <Link href="/datenschutz" className="hover:text-ink">Datenschutz</Link>
                <Link href="/agb" className="hover:text-ink">AGB</Link>
                <Link href="/widerrufsrecht" className="hover:text-ink">Widerrufsrecht</Link>
                <Link href="/cookie-einstellungen" className="hover:text-ink">Cookies</Link>
                <Link href="/barrierefreiheit" className="hover:text-ink">Barrierefreiheit</Link>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </SignedIn>
  );
}
