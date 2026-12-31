'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Locale } from '@/lib/i18n';
import { isPublicPage, publicTitle } from '@/lib/public-pages';
import type { Mode } from '@/lib/post';

type OfficeUser = { id: string; name: string; email: string; demo: boolean } | null;
type Handoff =
  | { kind: 'scan' | 'instruction'; text: string }
  | { kind: 'files'; files: File[] }
  | { kind: 'draft'; subject: string; body: string; deadlineHint: string };
type Options = {
  user: OfficeUser;
  locale: Locale;
  ai: boolean;
  mail: boolean;
  checkout: Mode;
  /** Actief Stripe-abonnement: volledige scanner (10 pagina's, server-OCR, archief). */
  premium: boolean;
};
type OfficeValue = Options & {
  de: boolean;
  stageTransfer: (item: Handoff) => string;
  claimTransfer: (key: string) => Handoff | undefined;
  changeLanguage: (language: Locale) => void;
  t: (nl: string, de: string) => string;
};
const OfficeContext = createContext<OfficeValue | null>(null);

export function OfficeProvider({
  user,
  locale: initial,
  ai,
  mail,
  checkout,
  premium,
  children,
}: Options & { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [locale, setLocale] = useState(initial);
  // One-shot client-side transfer. Never place documents or prompts in URLs, cookies or local storage.
  const scan = useRef<{ key: string; item: Handoff; timer: number } | null>(null);
  function stageTransfer(item: Handoff) {
    const key = crypto.randomUUID();
    if (scan.current) window.clearTimeout(scan.current.timer);
    const timer = window.setTimeout(() => {
      scan.current = null;
    }, 60_000);
    scan.current = { key, item, timer };
    return key;
  }
  function claimTransfer(key: string) {
    if (!scan.current || key !== scan.current.key) return;
    const { item, timer } = scan.current;
    window.clearTimeout(timer);
    scan.current = null;
    return item;
  }
  const de = locale === 'de';
  function changeLanguage(language: Locale) {
    setLocale(language);
    if (isPublicPage(pathname)) {
      const url = new URL(location.href);
      if (language === 'de') url.searchParams.set('taal', 'de');
      else url.searchParams.delete('taal');
      window.history.replaceState(null, '', url);
    }
    const https = location.protocol === 'https:';
    document.cookie = `cbo_language=${language}; Path=/; Max-Age=31536000; ${https ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax'}`;
    if (isPublicPage(pathname)) router.refresh();
  }
  useEffect(() => {
    document.documentElement.lang = locale;
    if (isPublicPage(pathname)) {
      document.title = publicTitle(pathname, de);
      return;
    }
    const titles: Record<string, [string, string]> = {
      scanner: ['Documentscanner', 'Dokumentenscanner'],
      gratis: ['Briefstudio', 'Briefstudio'],
      generator: ['Briefstudio', 'Briefstudio'],
      sjablonen: ['Sjablonen', 'Vorlagen'],
      brieven: ['Documenten', 'Dokumente'],
      agenda: ['Agenda', 'Kalender'],
      dashboard: ['Dashboard', 'Dashboard'],
      profiel: ['Mijn gegevens', 'Meine Daten'],
      contacten: ['Contacten', 'Kontakte'],
      clienten: ['Cliënten', 'Mandanten'],
      pakket: ['Post volgen', 'Sendung verfolgen'],
      bestellingen: ['Bestellingen', 'Bestellungen'],
      checkout: ['Verzenden per post', 'Per Post versenden'],
      admin: ['Printkamer', 'Druckraum'],
      login: ['Inloggen', 'Anmelden'],
      juridisch: ['Privacy en voorwaarden', 'Datenschutz und AGB'],
    };
    const page = titles[pathname.split('/')[1]];
    document.title = page
      ? `${page[de ? 1 : 0]} — CollaBrains Office`
      : 'CollaBrains Office — ' + (de ? 'Briefe ohne Grenzen versenden' : 'Brieven sturen zonder grenzen');
  }, [de, locale, pathname]);
  return (
    <OfficeContext.Provider
      value={{
        user,
        locale,
        de,
        ai,
        mail,
        checkout,
        premium,
        stageTransfer,
        claimTransfer,
        changeLanguage,
        t: (nl, german) => (de ? german : nl),
      }}
    >
      {children}
    </OfficeContext.Provider>
  );
}

export function useOffice() {
  const context = useContext(OfficeContext);
  if (!context) throw new Error('OfficeProvider ontbreekt.');
  return context;
}

export function signInLink(path: string, register = false) {
  const params = new URLSearchParams({ next: path });
  if (register) params.set('mode', 'register');
  return `/login?${params}`;
}

export function destination(candidate: string | null) {
  // Only in-app destinations; never follow a URL supplied by a third party.
  return candidate &&
    /^\/(dashboard|profiel|contacten|clienten|agenda|bestellingen|sjablonen|brieven|generator|checkout|pakket)(?:\/[a-z0-9-]+)?(?:\?[a-zA-Z0-9=&_%-]+)?$/.test(
      candidate,
    )
    ? candidate
    : '/dashboard';
}
