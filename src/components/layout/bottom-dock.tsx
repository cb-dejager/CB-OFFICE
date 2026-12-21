"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, FolderUser, MailPlus, Mailbox } from "lucide-react";
import { useI18n } from "@/i18n/provider";

/** Persistent navigation, without bypassing the app's existing session gates. */
export function BottomDock({ signedIn, dark = false }: { signedIn: boolean; dark?: boolean }) {
  const { locale } = useI18n();
  const de = locale === "de";
  const path = usePathname();
  const account = (url: string) => signedIn ? url : `/login?next=${encodeURIComponent(url)}`;
  const items = [
    { href: "/start", title: de ? "Senden" : "Versturen", icon: MailPlus, active: path === "/start" || path === "/generator" || path === "/brief-upload" || path === "/sjablonen" },
    { href: account("/mijn-post"), title: de ? "Meine Post" : "Mijn Post", icon: Mailbox, active: ["/mijn-post", "/dashboard", "/bestellingen", "/brieven"].some((part) => path === part || path.startsWith(`${part}/`)) },
    { href: account("/agenda"), title: de ? "Fristen" : "Termijnen", icon: CalendarDays, active: path === "/agenda" },
    { href: account("/dossier"), title: de ? "Profil" : "Dossier", icon: FolderUser, active: ["/dossier", "/profiel", "/clienten", "/contacten"].includes(path) },
  ];
  return <nav aria-label={de ? "Hauptnavigation" : "Hoofdnavigatie"} className={`postai-dock ${dark ? "postai-dock-dark" : ""}`}>
    {items.map(({ href, title, icon: Icon, active }) => <Link key={title} href={href} aria-current={active ? "page" : undefined} className={`postai-dock-item ${active ? "is-active" : ""}`}>
      <Icon size={20} strokeWidth={active ? 2.4 : 1.8} aria-hidden /> <span>{title}</span>
    </Link>)}
  </nav>;
}
