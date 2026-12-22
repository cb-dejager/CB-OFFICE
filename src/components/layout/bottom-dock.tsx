"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, House, UserRound, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { isRouteActive, mainNav } from "@/components/layout/main-nav";

type Tab = { href: string; label: string; icon: LucideIcon; routes: readonly string[] };

/** Predictable mobile tabs that stay in their dock and never cover page content. */
export function BottomDock({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const tabs: Tab[] = signedIn
    ? mainNav.map(({ labelKey, ...item }) => ({ ...item, label: t(labelKey) }))
    : [
        { href: "/start", label: t("nav.send"), icon: House, routes: ["/start"] },
        { href: "/gratis", label: t("nav.formShort"), icon: FileText, routes: ["/gratis"] },
        { href: "/login", label: t("nav.login"), icon: UserRound, routes: ["/login"] },
      ];

  return (
    <nav className="mobile-tabbar" aria-label={t("nav.quickActions")}>
      {tabs.map(({ href, label, icon: Icon, routes }) => {
        const active = isRouteActive(pathname, routes);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className="mobile-tab-link">
            <Icon size={21} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
