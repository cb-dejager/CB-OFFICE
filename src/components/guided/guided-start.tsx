"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpenText,
  Check,
  FilePenLine,
  FileText,
  Mail,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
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
  const actions: { href: string; icon: Icon; title: string; description: string; hint: string }[] = [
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
    },
  ];

  const steps = [t("start.stepUpload"), t("start.stepReview"), t("start.stepSend")];

  return (
    <div className="guided-page">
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
        <CookieNotice inline />

        <main className="guided-content" id="main">
          <motion.div
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="guided-inner"
          >
            <section className="guided-hero" aria-labelledby="start-title">
              <div className="guided-hero-copy">
                <div className="guided-eyebrow"><Sparkles size={14} aria-hidden /> {t("start.eyebrow")}</div>
                <h1 id="start-title">{t("start.heroTitle")}</h1>
                <p className="guided-hero-subtitle">{t("start.subtitle")}</p>
                <div className="guided-proof-row">
                  {["start.proofReview", "start.proofApproval", "start.proofCrossBorder"].map((key) => (
                    <span key={key} className="guided-proof-pill">
                      <Check size={14} aria-hidden />{t(key as "start.proofReview" | "start.proofApproval" | "start.proofCrossBorder")}
                    </span>
                  ))}
                </div>
              </div>
              <div className="guided-hero-art" aria-hidden="true">
                <span className="guided-art-orbit guided-art-orbit-one" />
                <span className="guided-art-orbit guided-art-orbit-two" />
                <div className="guided-mascot-frame">
                  <Image
                    src="/logo/collabrains-partner-api-icon-512.png"
                    alt=""
                    width={280}
                    height={280}
                    priority
                    className="guided-mascot"
                  />
                </div>
                <span className="guided-art-spark guided-art-spark-one"><Sparkles size={17} /></span>
                <span className="guided-art-spark guided-art-spark-two"><Check size={15} /></span>
                <span className="guided-art-caption">{t("start.mascotCaption")}</span>
              </div>
            </section>

            <section className="guided-primary-card" aria-labelledby="guided-upload-heading">
              <span className="guided-upload-mark"><Upload size={22} aria-hidden /></span>
              <div className="guided-upload-copy">
                <h2 id="guided-upload-heading">{t("start.uploadCardTitle")}</h2>
                <p id="guided-upload-status">{signedIn ? t("start.uploadSignedInNote") : t("start.uploadGuestNote")}</p>
              </div>
              <Link
                href={signedIn ? "/brief-upload" : "/bestellen"}
                className="guided-primary"
                aria-describedby="guided-upload-status"
              >
                <span>{t("start.upload")}</span><ArrowRight size={18} aria-hidden />
              </Link>
            </section>

            <section className="guided-process" aria-label={t("start.processLabel")}>
              {steps.map((step, index) => (
                <div className="guided-process-step" key={step}>
                  <span className="guided-process-number">0{index + 1}</span>
                  <span>{step}</span>
                  {index < steps.length - 1 && <span className="guided-process-line" aria-hidden />}
                </div>
              ))}
            </section>

            <section className="guided-options" aria-labelledby="guided-options-heading">
              <div className="guided-section-heading">
                <div>
                  <span className="guided-section-kicker">{t("start.otherWaysKicker")}</span>
                  <h2 id="guided-options-heading">{t("start.otherWays")}</h2>
                </div>
                <span className="guided-options-count">{t("start.optionsCount")}</span>
              </div>
              <div className="guided-choices">
                {actions.map(({ href, icon: Icon, title, description, hint }, index) => (
                  <motion.div
                    key={title}
                    initial={false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, delay: index * 0.04, ease: "easeOut" }}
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
              <ShieldCheck size={17} aria-hidden />
              <span>{t("start.controlNote")}</span>
            </div>
          </motion.div>
        </main>
      </div>
      <div className="guided-dock-slot lg:hidden"><BottomDock signedIn={signedIn} /></div>
    </div>
  );
}
