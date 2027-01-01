'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, Globe2, UserRound } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { AppLauncher } from './Apps';
import { AskBraini, BusinessLinks } from './Braini';
import './brand.css';

export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="office-wordmark" aria-label="CollaBrains Office">
      <Image
        src="/logo/collabrains-logo-wit.png"
        width={132}
        height={54}
        priority
        alt="CollaBrains"
        unoptimized
      />
      <strong>Office</strong>
    </Link>
  );
}

export function Flag({ country }: { country: string }) {
  return <span className={`nation-flag flag-${country.toLowerCase()}`} aria-hidden="true" />;
}

export function LanguageMenu() {
  const { locale, changeLanguage, t } = useOffice();
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setExpanded(false);
        root.current?.querySelector('button')?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [expanded]);
  return (
    <div
      ref={root}
      className="language-menu"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false);
      }}
    >
      <button
        type="button"
        className="lang-toggle"
        onClick={() => setExpanded((x) => !x)}
        aria-label={t('Taal kiezen', 'Sprache wählen') + `: ${locale.toUpperCase()}`}
        aria-expanded={expanded}
      >
        <Globe2 size={18} strokeWidth={1.8} /> {locale.toUpperCase()} <ChevronDown size={14} />
      </button>
      {expanded && (
        <div className="lang-list">
          {(['nl', 'de'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              lang={lang}
              aria-pressed={lang === locale}
              onClick={() => {
                changeLanguage(lang);
                setExpanded(false);
              }}
            >
              <Flag country={lang} />
              {lang === 'nl' ? 'Nederlands' : 'Deutsch'}
              {lang === locale && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function BrandHeader({
  home = false,
  workspace,
  active,
}: {
  home?: boolean;
  workspace?: ReactNode;
  active?: string;
}) {
  const { user, t } = useOffice();
  const [fixed, setFixed] = useState(false);
  useEffect(() => {
    const scrolled = () => setFixed(window.scrollY > 24);
    scrolled();
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => window.removeEventListener('scroll', scrolled);
  }, []);
  return (
    <header
      className={`office-header no-print ${fixed ? 'pinned' : ''} ${home ? 'over-sky' : ''} ${workspace ? 'in-office' : ''}`}
      data-active={active}
    >
      <div className={workspace ? 'wrap office-nav' : 'site-width office-nav'}>
        <Wordmark href={workspace && user ? '/dashboard' : '/'} />
        {!workspace && (
          <nav className="main-links" aria-label={t('Hoofdnavigatie', 'Hauptnavigation')}>
            <Link href="/#zo-werkt-het">{t('Zo werkt het', 'So funktioniert’s')}</Link>
            <Link href="/scanner" aria-current={active === '/scanner' ? 'page' : undefined}>
              {t('Scanner', 'Scanner')}
            </Link>
            <Link href="/sjablonen" aria-current={active === '/sjablonen' ? 'page' : undefined}>
              {t('Sjablonen', 'Vorlagen')}
            </Link>
            <Link href="/#tarieven">{t('Tarieven', 'Preise')}</Link>
            <Link
              href="/pakket"
              className="mail-tracking-nav"
              aria-current={active === '/pakket' ? 'page' : undefined}
            >
              {t('Post volgen', 'Sendung verfolgen')}
            </Link>
            <AppLauncher />
          </nav>
        )}
        <div className="office-nav-end">
          <LanguageMenu />
          {workspace || (
            <Link
              className="login-link"
              href={user ? '/dashboard' : '/login'}
              aria-label={user ? 'Dashboard' : t('Inloggen', 'Anmelden')}
            >
              <span>{user ? 'Dashboard' : t('Inloggen', 'Anmelden')}</span>
              <ArrowUpRight size={18} strokeWidth={2} />
              <UserRound size={18} />
            </Link>
          )}
          <div className="compact-launch">
            <AppLauncher compact />
          </div>
        </div>
      </div>
    </header>
  );
}

export function BrandFooter() {
  const { t, user } = useOffice();
  return (
    <footer className="brand-footer no-print">
      <div className="site-width">
        <div className="footer-main">
          <div>
            <Wordmark />
            <p>
              {t(
                'Je online postkantoor voor Nederland en Duitsland.',
                'Dein Online-Postamt für Deutschland und die Niederlande.',
              )}
            </p>
          </div>
          <div>
            <h3>Office</h3>
            <Link href="/#zo-werkt-het">{t('Zo werkt het', 'So funktioniert’s')}</Link>
            <Link href="/prijzen">{t('Office Premium', 'Office Premium')}</Link>
            <Link href="/#tarieven">{t('Tarieven per brief', 'Preise pro Brief')}</Link>
            <Link href="/sjablonen">{t('Sjablonen', 'Vorlagen')}</Link>
            <Link href="/scanner">{t('Documentscanner', 'Dokumentenscanner')}</Link>
            <Link href="/pdf-ondertekenen">{t('PDF ondertekenen', 'PDF unterschreiben')}</Link>
            <Link href="/gratis">{t('Gratis tool', 'Gratis-Tool')}</Link>
            <Link href={user ? '/dashboard' : '/login'}>
              {user ? 'Dashboard' : t('Inloggen', 'Anmelden')}
            </Link>
          </div>
          <div>
            <h3>{t('Hulp', 'Hilfe')}</h3>
            <Link href="/#faq">FAQ</Link>
            <Link href="/pakket">{t('Pakket volgen', 'Paket verfolgen')}</Link>
            <Link href="/admin">{t('Printkamer', 'Druckraum')}</Link>
            <a href="https://collabrains.nl" target="_blank" rel="noreferrer">
              CollaBrains.nl <ArrowUpRight size={14} />
            </a>
          </div>
          <div>
            <h3>{t('Contact', 'Kontakt')}</h3>
            <AskBraini />
            <a href="https://support.collabrains.nl" target="_blank" rel="noreferrer">
              Support <ArrowUpRight size={14} />
            </a>
            <BusinessLinks />
          </div>
        </div>
        <div className="footer-small">
          <span>© {new Date().getFullYear()} CollaBrains Office</span>
          <Link href="/juridisch">{t('Privacy & voorwaarden', 'Datenschutz & AGB')}</Link>
        </div>
      </div>
    </footer>
  );
}
