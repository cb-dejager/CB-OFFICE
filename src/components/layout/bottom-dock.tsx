"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Mailbox, PackageCheck, Send, UserRound } from "lucide-react";
import { useI18n } from "@/i18n/provider";

type Tab = { href: string; label: string; icon: typeof Send };

function routeIsActive(pathname: string, href: string): boolean {
  if (href === "/start") {
    return ["/start", "/generator", "/brief-upload", "/sjablonen"].some(
      (route) => pathname === route || pathname.startsWith(`${route}/`),
    );
  }
  if (href === "/mijn-post") {
    return ["/mijn-post", "/dashboard", "/brieven", "/agenda"].some(
      (route) => pathname === route || pathname.startsWith(`${route}/`),
    );
  }
  if (href === "/bestellingen") {
    return pathname === "/bestellingen" || pathname.startsWith("/bestellingen/");
  }
  if (href === "/dossier") {
    return ["/dossier", "/profiel", "/clienten", "/contacten", "/admin", "/probleem-melden"].some(
      (route) => pathname === route || pathname.startsWith(`${route}/`),
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Predictable mobile tabs that stay in their dock and never cover page content. */
export function BottomDock({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const tabs: Tab[] = signedIn
    ? [
        { href: "/start", label: t("nav.send"), icon: Send },
        { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
        { href: "/bestellingen", label: t("nav.orders"), icon: PackageCheck },
        { href: "/dossier", label: t("nav.account"), icon: UserRound },
      ]
    : [
        { href: "/start", label: t("nav.send"), icon: Send },
        { href: "/gratis", label: t("nav.freeTool"), icon: FileText },
        { href: "/login", label: t("nav.login"), icon: UserRound },
      ];

  return (
    <nav className="mobile-tabbar" aria-label={t("nav.quickActions")}>
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = routeIsActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className="mobile-tab-link"
          >
            <Icon size={19} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
