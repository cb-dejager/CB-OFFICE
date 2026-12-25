'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Bell,
  BookUser,
  CalendarDays,
  ChevronRight,
  FileText,
  House,
  LayoutTemplate,
  LogOut,
  Menu,
  Package,
  Plus,
  UserRound,
  Users,
  X,
  Truck,
  CheckCheck,
  Printer,
  Archive,
} from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { BrandHeader } from './BrandHeader';
import { api } from './UI';
import { formatDay, type Notice } from '@/lib/office';
import './workspace.css';

function Inbox() {
  const { t, de } = useOffice();
  const [notes, setNotes] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => {
    let active = true;
    api<{ notifications: Notice[] }>('notifications')
      .then((data) => {
        if (active) {
          setNotes(data.notifications);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    function close(e: Event) {
      if (!panel.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    return () => {
      active = false;
      document.removeEventListener('pointerdown', close);
    };
  }, [path, open]);
  async function markAll() {
    try {
      await api('notifications', 'POST', { action: 'mark_all' });
      setNotes((items) => items.map((x) => ({ ...x, isRead: true })));
    } catch {
      setError(true);
    }
  }
  const noteLabels: Record<string, string> = {
    order_test: t('Testbestelling geplaatst', 'Testbestellung erstellt'),
    order_paid: t('Betaling ontvangen', 'Zahlung eingegangen'),
    order_printed: t('Brief geprint', 'Brief gedruckt'),
    order_sent: t('Brief verstuurd', 'Brief versendet'),
    order_expired: t('Betaallink verlopen', 'Zahlungslink abgelaufen'),
    order_failed: t('Betaling mislukt', 'Zahlung fehlgeschlagen'),
    order_cancelled: t('Bestelling geannuleerd', 'Bestellung storniert'),
  };
  const unread = notes.filter((n) => !n.isRead).length;
  return (
    <div
      className="inbox"
      ref={panel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button
        className="inbox-trigger"
        aria-expanded={open}
        aria-label={
          unread
            ? t(`Meldingen: ${unread} ongelezen`, `Benachrichtigungen: ${unread} ungelesen`)
            : t('Meldingen', 'Benachrichtigungen')
        }
        onClick={() => setOpen(!open)}
      >
        <Bell size={19} />
        {unread > 0 && <span>{unread}</span>}
      </button>
      {open && (
        <div className="inbox-panel">
          <div className="flex items-center justify-between gap-3 border-b p-4">
            <b>{t('Meldingen', 'Benachrichtigungen')}</b>
            {unread > 0 && (
              <button className="flex items-center gap-1 text-xs font-bold text-brand" onClick={markAll}>
                <CheckCheck size={14} />
                {t('Alles gelezen', 'Alle gelesen')}
              </button>
            )}
          </div>
          {error || !notes.length ? (
            <p className="p-6 text-center text-sm text-mute">
              {error
                ? t('Laden mislukt.', 'Laden fehlgeschlagen.')
                : t('Geen meldingen.', 'Keine Benachrichtigungen.')}
            </p>
          ) : (
            notes.map((n) => (
              <Link
                key={n.id}
                href={n.payload?.orderId ? `/bestellingen/${n.payload.orderId}` : '/bestellingen'}
                onClick={() => {
                  setOpen(false);
                  if (!n.isRead)
                    void api('notifications', 'POST', { action: 'mark_read', id: n.id })
                      .then(() =>
                        setNotes((old) =>
                          old.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)),
                        ),
                      )
                      .catch(() => setError(true));
                }}
                className="block border-b px-4 py-3 last:border-0 hover:bg-brand-soft"
              >
                <p className={`text-sm ${n.isRead ? 'font-medium' : 'font-extrabold'}`}>
                  {n.kind !== 'order_test' && n.payload?.test ? 'Test · ' : ''}
                  {noteLabels[n.kind] || 'CollaBrains Office'}
                </p>
                <p className="mt-1 text-xs text-mute">
                  {n.payload?.orderNumber} · {formatDay(n.createdAt, de)} {n.payload?.trackingCode}
                </p>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, t } = useOffice();
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const nav = [
    { href: '/dashboard', title: 'Dashboard', icon: House },
    { href: '/brieven', title: t('Documenten', 'Dokumente'), icon: FileText },
    { href: '/sjablonen', title: t('Sjablonen', 'Vorlagen'), icon: LayoutTemplate },
    { href: '/archief', title: t('Archief', 'Archiv'), icon: Archive },
    { href: '/agenda', title: t('Agenda', 'Kalender'), icon: CalendarDays },
    { href: '/bestellingen', title: t('Bestellingen', 'Bestellungen'), icon: Package },
    { href: '/pakket', title: t('Pakket volgen', 'Paket verfolgen'), icon: Truck },
    { href: '/contacten', title: t('Contacten', 'Kontakte'), icon: BookUser },
    { href: '/clienten', title: t('Cliënten', 'Mandanten'), icon: Users },
    { href: '/profiel', title: t('Mijn gegevens', 'Meine Daten'), icon: UserRound },
  ];
  const initials = (user?.name || 'CB')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  function active(href: string) {
    return path === href || path.startsWith(href + '/');
  }
  async function logout() {
    await api('auth/logout', 'POST');
    window.location.replace('/');
  }
  const menu = (
    <nav className="workspace-menu" aria-label={t('Werkruimte', 'Arbeitsbereich')}>
      <Link className="new-letter cb-btn cb-btn-violet" href="/generator">
        <Plus size={19} />
        {t('Nieuwe brief', 'Neuer Brief')}
      </Link>
      {nav.map(({ href, title, icon: Icon }, i) => (
        <div key={href}>
          {i === 6 && <div className="menu-line" />}
          <Link aria-current={active(href) ? 'page' : undefined} href={href}>
            <Icon size={18} />
            {title}
            {active(href) && <ChevronRight size={14} className="ml-auto" />}
          </Link>
        </div>
      ))}
      <div className="menu-line" />
      <Link href="/">
        <ArrowUpRight size={17} />
        Office home
      </Link>
      <Link href="/admin">
        <Printer size={17} />
        {t('Printkamer', 'Druckraum')}
      </Link>
      <button onClick={logout}>
        <LogOut size={17} />
        {t('Uitloggen', 'Abmelden')}
      </button>
    </nav>
  );
  return (
    <div className="workspace">
      <BrandHeader
        workspace={
          <>
            <Inbox />
            <Link className="workspace-avatar" title={user?.name} href="/profiel">
              {initials}
            </Link>
          </>
        }
      />
      <div className="wrap workspace-layout">
        <aside className="no-print">
          <div>{menu}</div>
        </aside>
        <main>
          {user?.demo && (
            <div className="trial-strip no-print">
              <span>
                <b>Demo</b>
                {t('Gebruik alleen fictieve gegevens.', 'Nur fiktive Daten verwenden.')}
              </span>
              <Link href="/login?mode=register">
                {t('Eigen account', 'Eigenes Konto')} <ArrowUpRight size={14} />
              </Link>
            </div>
          )}
          {children}
        </main>
      </div>
      <nav className="mobile-tabs no-print" aria-label={t('Snel naar', 'Schnellzugriff')}>
        {[nav[0], nav[1], null, nav[3]].map((item) =>
          item ? (
            <Link key={item.href} href={item.href} aria-current={active(item.href) ? 'page' : undefined}>
              <item.icon size={19} />
              {item === nav[0] ? 'Home' : item.title}
            </Link>
          ) : (
            <Link aria-label={t('Nieuwe brief', 'Neuer Brief')} key="create" href="/generator">
              <span>
                <Plus size={23} />
              </span>
            </Link>
          ),
        )}
        <button onClick={() => drawer.current?.showModal()}>
          <Menu size={20} />
          {t('Meer', 'Mehr')}
        </button>
      </nav>
      <dialog
        ref={drawer}
        className="drawer-menu"
        onClick={(e) => {
          if (e.target === drawer.current || (e.target as HTMLElement).closest('a')) drawer.current?.close();
        }}
      >
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg">{t('Werkruimte', 'Arbeitsbereich')}</h2>
            <button
              className="icon-ctrl"
              aria-label={t('Sluiten', 'Schließen')}
              onClick={() => drawer.current?.close()}
            >
              <X size={16} />
            </button>
          </div>
          {menu}
        </div>
      </dialog>
    </div>
  );
}
