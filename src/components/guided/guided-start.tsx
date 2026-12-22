"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import { motion } from "framer-motion";
import { ArrowRight, BookOpenText, FilePenLine, FileText, Mail, ShieldCheck, Sparkles, Upload } from "lucide-react";
import { BottomDock } from "@/components/layout/bottom-dock";
import { NotificationBell } from "@/components/layout/notification-bell";
import { BrandMark } from "@/components/layout/marketing-shell";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { api, getFallbackSessionToken } from "@/lib/api-client";
import { profileRepository } from "@/lib/profile/repository";
import type { SessionUser } from "@/lib/types";
import { useI18n } from "@/i18n/provider";

type Icon = ComponentType<{ className?: string; size?: number; "aria-hidden"?: boolean }>;

export function GuidedStart({
  initialUserId,
  initialUserEmail,
}: {
  initialUserId: string | null;
  initialUserEmail: string | null;
}) {
  const { t } = useI18n();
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
  const actions: { href: string; icon: Icon; title: string; description: string; hint: string; free?: boolean }[] = [
    {
      href: account("/generator?mode=letter&intent=write"),
      icon: FilePenLine,
      title: t("start.write"),
      description: t("start.writeDescription"),
      hint: signedIn ? t("start.inAccount") : t("start.accountNeeded"),
    },
    {
      href: account("/generator?mode=letter&intent=reply"),
      icon: Mail,
      title: t("start.reply"),
      description: t("start.replyDescription"),
      hint: signedIn ? t("start.inAccount") : t("start.accountNeeded"),
    },
    {
      href: account("/sjablonen"),
      icon: BookOpenText,
      title: t("start.template"),
      description: t("start.templateDescription"),
      hint: signedIn ? t("start.inAccount") : t("start.accountNeeded"),
    },
    {
      href: "/gratis",
      icon: FileText,
      title: t("start.form"),
      description: t("start.formDescription"),
      hint: t("start.withoutAccount"),
      free: true,
    },
  ];

  return (
    <div className="guided-page">
      <CookieNotice />
      <div className="guided-shell">
        <header className="guided-header">
          <Link href="/start" aria-label="CollaBrains PostAI" className="guided-brand">
            <BrandMark compact inverted={false} showProductTag={false} />
            <span className="guided-brand-label">PostAI</span>
          </Link>
          <div className="guided-controls">
            <nav className="guided-desktop-nav" aria-label={t("nav.main")}>
              <Link href="/start" aria-current="page">{t("nav.send")}</Link>
              <Link href={account("/mijn-post")}>{t("nav.myPost")}</Link>
              <Link href={account("/dossier")}>{t("nav.account")}</Link>
            </nav>
            {signedIn && <NotificationBell className="guided-notifications" />}
            <LanguageSwitcher className="guided-language" />
          </div>
        </header>

        <main className="guided-content" id="main">
          <motion.div
            // Keep the server and first client render identical. The initial state
            // used to depend on matchMedia via useReducedMotion(), which caused a
            // hydration mismatch for visitors with reduced motion enabled.
            initial={false}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.38, ease: "easeOut" }}
            className="guided-inner"
          >
            <div className="guided-intro">
              <span className="guided-orbit">
                <Image src="/logo/icons/icon-192.png" alt="" width={82} height={82} priority className="guided-logo" />
              </span>
              <div className="guided-eyebrow"><Sparkles size={13} aria-hidden /> {t("start.eyebrow")}</div>
              <h1>{t("start.title")}</h1>
              <p>{t("start.subtitle")}</p>
            </div>

            <section className="guided-primary-area" aria-labelledby="guided-upload-heading">
              <h2 id="guided-upload-heading" className="sr-only">{t("start.upload")}</h2>
              <Link
                href={signedIn ? "/brief-upload" : "/bestellen"}
                className="guided-primary"
                aria-describedby="guided-upload-status"
              >
                <Upload size={19} aria-hidden />
                {t("start.upload")}
                <ArrowRight size={17} aria-hidden />
              </Link>
              <p id="guided-upload-status" className="guided-availability">
                {signedIn ? t("start.uploadSignedInNote") : t("start.uploadGuestNote")}
              </p>
            </section>

            <section className="guided-options" aria-labelledby="guided-options-heading">
              <h2 id="guided-options-heading" className="guided-options-heading">{t("start.otherWays")}</h2>
              <div className="guided-choices">
                {actions.map(({ href, icon: Icon, title, description, hint, free }, index) => (
                  <motion.div
                    key={title}
                    // Avoid media-query-dependent first-render styles so the
                    // translated choices hydrate cleanly in every locale/device.
                    initial={false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.34, delay: index * 0.05, ease: "easeOut" }}
                  >
                    <Link href={href} className="guided-choice">
                      <span className="guided-choice-icon"><Icon size={21} aria-hidden /></span>
                      <span className="guided-choice-copy">
                        <span className="guided-choice-title">{title}</span>
                        <span className="guided-choice-desc">{description}</span>
                        <span className="guided-choice-tag">{hint}</span>
                      </span>
                      <span className="guided-chevron"><ArrowRight size={17} aria-hidden /></span>
                    </Link>
                  </motion.div>
                ))}
              </div>
            </section>

            <div className="guided-trust">
              <ShieldCheck size={16} aria-hidden />
              <span>{t("start.controlNote")}</span>
            </div>
          </motion.div>
        </main>
      </div>
      <div className="lg:hidden"><BottomDock signedIn={signedIn} dark /></div>
    </div>
  );
}
