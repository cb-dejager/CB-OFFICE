"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MailPlus, Mailbox, UserRound } from "lucide-react";
import { useI18n } from "@/i18n/provider";

/** Three primary destinations; secondary tools live inside Mijn Post and Account. */
export function BottomDock({ signedIn, dark = false }: { signedIn: boolean; dark?: boolean }) {
  const { locale } = useI18n();
  const de = locale === "de";
  const path = usePathname();
  const account = (url: string) => signedIn ? url : `/login?next=${encodeURIComponent(url)}`;
  const sendPaths = ["/start", "/generator", "/brief-upload", "/sjablonen", "/gratis"];
  const postPaths = ["/mijn-post", "/dashboard", "/brieven", "/bestellingen", "/agenda", "/checkout"];
  const accountPaths = ["/dossier", "/profiel", "/clienten", "/contacten", "/admin", "/probleem-melden"];
  const items = [
    { href: "/start", title: de ? "Senden" : "Versturen", icon: MailPlus, active: sendPaths.some((part) => path === part || path.startsWith(`${part}/`)) },
    { href: account("/mijn-post"), title: de ? "Meine Post" : "Mijn Post", icon: Mailbox, active: postPaths.some((part) => path === part || path.startsWith(`${part}/`)) },
    { href: account("/dossier"), title: de ? "Konto" : "Account", icon: UserRound, active: accountPaths.some((part) => path === part || path.startsWith(`${part}/`)) },
  ];

  return (
    <nav aria-label={de ? "Hauptnavigation" : "Hoofdnavigatie"} className={`postai-dock ${dark ? "postai-dock-dark" : ""}`}>
      {items.map(({ href, title, icon: Icon, active }) => (
        <Link key={title} href={href} aria-current={active ? "page" : undefined} className={`postai-dock-item ${active ? "is-active" : ""}`}>
          <Icon size={20} strokeWidth={active ? 2.4 : 1.8} aria-hidden />
          <span>{title}</span>
        </Link>
      ))}
    </nav>
  );
}
