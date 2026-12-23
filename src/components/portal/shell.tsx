"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, FileText, FolderOpen, Inbox, LayoutGrid, LogOut, Menu, Send, ShieldCheck, Mail, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLogout } from "@/hooks/use-logout";
import { DISCLAIMER } from "@/lib/portal/model";
import { Braini } from "./braini";
import { PortalData, usePortal } from "./data";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/portal", label: "Übersicht", icon: LayoutGrid },
  { href: "/portal/vorgaenge", label: "Meine Vorgänge", icon: FolderOpen },
  { href: "/portal/anfragen", label: "Meine Anfragen", icon: Send },
  { href: "/portal/postfach", label: "Postfach", icon: Inbox },
  { href: "/portal/dokumente", label: "Dokumente", icon: FileText },
  { href: "/portal/termine", label: "Termine und Fristen", icon: CalendarDays },
];

function NavList({ items, onNavigate, unread = 0 }: { items: typeof NAV; onNavigate: () => void; unread?: number }) {
  const pathname = usePathname();
  return (
    <ul>
      {items.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link href={href} onClick={onNavigate} className="cbp-nav-link" aria-current={(href === "/portal" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined}>
            <Icon size={20} aria-hidden />{label}
            {href === "/portal/postfach" && unread > 0 && <span className="cbp-nav-count">{unread}<span className="cbp-sr"> ungelesen</span></span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Navigation({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const { logout, pending } = useLogout();
  const close = () => setOpen(false);
  return (
    <div className="cbp-side">
      <div className="cbp-side-head">
        <Link href="/portal" className="cbp-logo" onClick={close}>
          <Image src="/logo/collabrains-logo.png" alt="CollaBrains – Startseite Mein CollaBrains" width={880} height={361} priority />
        </Link>
        <button type="button" className="cbp-menu-button" aria-expanded={open} aria-controls="cbp-menu" onClick={() => setOpen(!open)}>
          <Menu size={20} aria-hidden />Menü
        </button>
      </div>
      <nav id="cbp-menu" className="cbp-side-body" data-open={open} aria-label="Mein CollaBrains">
        <p className="cbp-side-label">Mein CollaBrains</p>
        <NavList items={NAV} onNavigate={close} unread={unread} />
        <div className="cbp-side-foot">
          <NavList onNavigate={close} items={[
            { href: "/portal/informationen", label: "Datenschutz und Hilfe", icon: ShieldCheck },
            { href: "/start", label: "Zu PostAI", icon: Mail },
          ]} />
          <form method="post" action="/api/auth/logout" onSubmit={logout}>
            <button type="submit" className="cbp-nav-link" disabled={pending}><LogOut size={20} aria-hidden />Abmelden</button>
          </form>
        </div>
      </nav>
    </div>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  const [brainiOpen, setBrainiOpen] = useState(false);
  const openBraini = useCallback(() => setBrainiOpen(true), []);
  const [unread, setUnread] = useState(0);
  return (
    <div className="cbp" lang="de">
      <a className="cbp-skip" href="#inhalt">Zum Inhalt springen</a>
      <Navigation unread={unread} />
      <div className="cbp-content">
        <p className="cbp-independent"><ShieldCheck size={18} aria-hidden /><span>{DISCLAIMER}</span></p>
        <main id="inhalt" className="cbp-main" tabIndex={-1}>
          <PortalData openBraini={openBraini}>
            {children}
            <BrainiMount open={brainiOpen} onOpenChange={setBrainiOpen} onUnread={setUnread} />
          </PortalData>
        </main>
      </div>
    </div>
  );
}

function BrainiMount({ onUnread, ...props }: { open: boolean; onOpenChange: (open: boolean) => void; onUnread: (count: number) => void }) {
  const { data, reload } = usePortal();
  const unread = data.messages.filter((m) => m.sender === "staff" && !m.readAt).length;
  useEffect(() => onUnread(unread), [unread, onUnread]);
  return <Braini {...props} onSent={reload} />;
}
