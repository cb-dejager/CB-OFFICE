"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import { ArrowRight, FileText, Mail, PenLine, Send, ShieldCheck } from "lucide-react";
import { BottomDock } from "@/components/layout/bottom-dock";
import { NotificationBell } from "@/components/layout/notification-bell";
import { BrandMark } from "@/components/layout/marketing-shell";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { mainNav } from "@/components/layout/main-nav";
import { api, getFallbackSessionToken } from "@/lib/api-client";
import { SHIPPING_PRICES_CENTS, formatMoney } from "@/lib/pricing";
import { profileRepository } from "@/lib/profile/repository";
import type { SessionUser } from "@/lib/types";
import { useI18n } from "@/i18n/provider";

type Icon = ComponentType<{ className?: string; size?: number; "aria-hidden"?: boolean }>;

/** The one place where every task starts: four plain questions, one tap each. */
export function GuidedStart({
  initialUserId,
  initialUserEmail,
}: {
  initialUserId: string | null;
  initialUserEmail: string | null;
}) {
  const { t, locale } = useI18n();
  const [signedIn, setSignedIn] = useState(Boolean(initialUserId));

  useEffect(() => {
    if (initialUserId && initialUserEmail) {
      void profileRepository.get(initialUserId, initialUserEmail).catch(() => {});
      return;
    }
    if (!getFallbackSessionToken()) return;
    const controller = new AbortController();
    api<{ user: SessionUser }>("/api/auth/me", { signal: controller.signal })
      .then(({ user }) => {
        if (controller.signal.aborted) return;
        setSignedIn(true);
        void profileRepository.get(user.id, user.email).catch(() => {});
      })
      .catch(() => {});
    return () => controller.abort();
  }, [initialUserId, initialUserEmail]);

  const account = (path: string) => signedIn ? path : `/login?next=${encodeURIComponent(path)}`;
  const actions: { href: string; icon: Icon; title: string; description: string; hint: string }[] = [
    {
      href: account("/generator?mode=letter&intent=reply"),
      icon: Mail,
      title: t("start.reply"),
      description: t("start.replyDescription"),
      hint: t("start.accountNeeded"),
    },
    {
      href: account("/generator?mode=letter&intent=write"),
      icon: PenLine,
      title: t("start.write"),
      description: t("start.writeDescription"),
      hint: t("start.accountNeeded"),
    },
    {
      href: "/bestellen",
      icon: Send,
      title: t("start.sendPdf"),
      description: t("start.sendPdfDescription", { price: formatMoney(SHIPPING_PRICES_CENTS.standard, locale) }),
      hint: t("start.withoutAccount"),
    },
    {
      href: signedIn ? "/generator?mode=form" : "/gratis",
      icon: FileText,
      title: t("start.form"),
      description: t("start.formDescription"),
      hint: t("start.withoutAccount"),
    },
  ];

  return (
    <div className="guided-page">
      <div className="guided-shell">
        <header className="guided-header">
          <Link href={signedIn ? "/start" : "/"} aria-label="CollaBrains PostAI" className="guided-brand">
            <BrandMark compact inverted={false} showProductTag={false} />
            <span className="guided-brand-label">PostAI</span>
          </Link>
          <div className="guided-controls">
            <nav className="guided-desktop-nav" aria-label={t("nav.main")}>
              {signedIn ? mainNav.map(({ href, labelKey }) => (
                <Link key={href} href={href} aria-current={href === "/start" ? "page" : undefined}>{t(labelKey)}</Link>
              )) : (
                <>
                  <Link href="/start" aria-current="page">{t("nav.send")}</Link>
                  <Link href="/gratis">{t("nav.freeTool")}</Link>
                  <Link href="/login">{t("nav.login")}</Link>
                </>
              )}
            </nav>
            {signedIn && <NotificationBell className="guided-notifications" />}
            <LanguageSwitcher className="guided-language" />
          </div>
        </header>
        <CookieNotice inline />

        <main className="guided-content" id="main">
          <div className="guided-inner">
            <section className="guided-hero" aria-labelledby="start-title">
              <div className="guided-hero-copy">
                <h1 id="start-title">{t("start.heroTitle")}</h1>
                <p className="guided-hero-subtitle">{t("start.subtitle")}</p>
              </div>
              <Image
                src="/logo/collabrains-partner-api-icon-512.png"
                alt=""
                width={280}
                height={280}
                priority
                className="guided-mascot"
              />
            </section>

            <div className="guided-choices">
              {actions.map(({ href, icon: Icon, title, description, hint }) => (
                <Link key={title} href={href} className="guided-choice">
                  <span className="guided-choice-icon"><Icon size={24} aria-hidden /></span>
                  <span className="guided-choice-copy">
                    <span className="guided-choice-title">{title}</span>
                    <span className="guided-choice-desc">{description}</span>
                    {!signedIn && <span className="guided-choice-tag">{hint}</span>}
                  </span>
                  <span className="guided-chevron"><ArrowRight size={18} aria-hidden /></span>
                </Link>
              ))}
            </div>

            <div className="guided-links">
              {signedIn && <p>{t("start.continue")} <Link href="/mijn-post">{t("start.continueCta")}</Link></p>}
              <p>{t("start.templatesHint")} <Link href={account("/sjablonen")}>{t("start.templatesCta")}</Link></p>
            </div>

            <p className="guided-trust">
              <ShieldCheck size={18} aria-hidden />
              <span>{t("start.controlNote")}</span>
            </p>
          </div>
        </main>
      </div>
      <div className="guided-dock-slot lg:hidden"><BottomDock signedIn={signedIn} /></div>
    </div>
  );
}
