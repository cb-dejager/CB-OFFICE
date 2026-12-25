'use client';

import Link from 'next/link';
import { useRef, useId, useState } from 'react';
import {
  CalendarDays,
  Files,
  LayoutTemplate,
  Package,
  PackageCheck,
  PenLine,
  ScanLine,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useOffice, signInLink } from './OfficeProvider';
import './apps.css';

export const apps = [
  { id: 'scan', nl: 'Scannen', de: 'Scannen', path: '/scanner', guest: '/scanner' },
  { id: 'ai', nl: 'Braini AI', de: 'Braini KI', path: '/generator?start=ai', guest: '/gratis?start=ai' },
  { id: 'docs', nl: 'Documenten', de: 'Dokumente', path: '/brieven' },
  { id: 'templates', nl: 'Sjablonen', de: 'Vorlagen', path: '/sjablonen', guest: '/sjablonen' },
  { id: 'orders', nl: 'Bestellingen', de: 'Bestellungen', path: '/bestellingen' },
  { id: 'agenda', nl: 'Agenda', de: 'Kalender', path: '/agenda' },
  { id: 'parcel', nl: 'Pakket', de: 'Paket', path: '/pakket', guest: '/pakket' },
  { id: 'profile', nl: 'Mijn gegevens', de: 'Meine Daten', path: '/profiel' },
];

const glyphs = {
  scan: ScanLine,
  ai: Sparkles,
  docs: Files,
  templates: LayoutTemplate,
  orders: PackageCheck,
  agenda: CalendarDays,
  parcel: Package,
  profile: UserRound,
  fountain_pen: PenLine,
};

export function AppIcon({ name, plain = false }: { name: string; plain?: boolean }) {
  const Icon = glyphs[name as keyof typeof glyphs] || Files;
  if (plain) return <Icon aria-hidden="true" />;
  return (
    <span className={`application-glyph glyph-${name}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

export function AppGrid({ inSheet = false, onFollow }: { inSheet?: boolean; onFollow?: () => void }) {
  const { user, locale, t } = useOffice();
  return (
    <nav
      className={`app-links ${inSheet ? 'app-sheet-grid' : 'app-dock'}`}
      aria-label={t('Alle apps', 'Alle Apps')}
    >
      {apps.map((app) => (
        <Link
          key={app.id}
          prefetch={false}
          className="app-tile"
          href={user ? app.path : app.guest || signInLink(app.path)}
          onClick={onFollow}
        >
          <AppIcon name={app.id} />
          <span>{app[locale]}</span>
        </Link>
      ))}
    </nav>
  );
}

export function GridSymbol() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
      {[2.6, 9, 15.4].map((y) =>
        [2.6, 9, 15.4].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.73" />),
      )}
    </svg>
  );
}

export function AppLauncher({ compact = false }: { compact?: boolean }) {
  const { t } = useOffice();
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const start = useRef(0);
  const id = useId();
  const title = t('Alle apps', 'Alle Apps');
  const close = () => sheet.current?.close();
  return (
    <>
      <button
        type="button"
        className={`apps-trigger ${compact ? 'is-compact' : ''}`}
        onClick={(event) => {
          sheet.current?.showModal();
          if (event.detail > 0) sheet.current?.focus({ preventScroll: true });
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-controls={id}
        aria-expanded={open}
        aria-label={title}
        title={title}
      >
        <GridSymbol />
        <span>{title}</span>
      </button>
      <dialog
        className="apps-popup"
        id={id}
        ref={sheet}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === sheet.current) close();
        }}
        aria-labelledby={`${id}-heading`}
      >
        <div
          className="app-sheet"
          onTouchStart={(e) => {
            start.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            if (e.changedTouches[0].clientY - start.current > 65 && !sheet.current?.scrollTop) close();
          }}
        >
          <div className="app-sheet-top">
            <h2 id={`${id}-heading`}>{title}</h2>
            <button
              type="button"
              className="close-sheet"
              aria-label={t('Sluiten', 'Schließen')}
              onClick={close}
            >
              <X size={18} />
            </button>
          </div>
          <AppGrid inSheet onFollow={close} />
          <a className="sheet-parent" href="https://collabrains.nl" target="_blank" rel="noreferrer">
            collabrains.nl
          </a>
        </div>
      </dialog>
    </>
  );
}
