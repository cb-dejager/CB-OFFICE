'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, LockKeyhole, LogOut, Printer } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { BrandHeader, Wordmark, LanguageMenu } from './BrandHeader';
import { OrderDesk } from './OrderDesk';
import { Readiness } from './Readiness';
import { api, RequestError } from './UI';
import '@/app/login/login.css';

export function PrintRoom({ signedIn }: { signedIn: boolean }) {
  const { t } = useOffice();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  async function unlock(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('admin/login', 'POST', { password: new FormData(e.currentTarget).get('password') });
      window.location.reload();
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof RequestError && err.status === 429
          ? t('Te veel pogingen. Probeer het later opnieuw.', 'Zu viele Versuche. Bitte später versuchen.')
          : t(
              'Inloggen mislukt. Controleer het wachtwoord.',
              'Anmeldung fehlgeschlagen. Prüfe dein Passwort.',
            ),
      );
    }
  }
  if (!signedIn)
    return (
      <div className="auth-site">
        <header className="site-width office-nav">
          <Wordmark />
          <LanguageMenu />
        </header>
        <main className="mx-auto flex min-h-[78svh] max-w-[500px] flex-col justify-center px-5 py-10">
          <div className="auth-box">
            <div className="mb-5 inline-grid size-12 place-items-center rounded-2xl bg-violet-500/15 text-violet-300">
              <Printer size={24} />
            </div>
            <h1>{t('Printkamer', 'Druckraum')}</h1>
            <p>
              {t(
                'Alleen voor beheerders. De sessie blijft maximaal 12 uur actief.',
                'Nur für Administratoren. Die Sitzung ist maximal 12 Stunden gültig.',
              )}
            </p>
            <form onSubmit={unlock}>
              <label>
                {t('Beheerderswachtwoord', 'Administratorpasswort')}
                <input
                  type="password"
                  name="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  maxLength={512}
                />
              </label>
              {error && (
                <div className="auth-error" role="alert">
                  {error}
                </div>
              )}
              <button type="submit" className="cb-btn cb-btn-violet" disabled={busy}>
                <LockKeyhole size={16} />
                {t('Ontgrendelen', 'Entsperren')}
              </button>
            </form>
          </div>
          <Link className="auth-back" href="/">
            <ArrowLeft size={16} />
            {t('Terug naar Office', 'Zurück zu Office')}
          </Link>
        </main>
      </div>
    );
  return (
    <div className="light-site">
      <BrandHeader
        workspace={
          <button
            type="button"
            className="inline-flex items-center gap-2 text-sm font-bold"
            aria-label={t('Vergrendelen', 'Sperren')}
            onClick={async () => {
              await api('admin/logout', 'POST');
              window.location.replace('/admin');
            }}
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">{t('Vergrendelen', 'Sperren')}</span>
          </button>
        }
      />
      <main className="mx-auto max-w-6xl px-5 py-9 md:px-9">
        <div className="pill-list">
          <button aria-pressed={!settings} type="button" onClick={() => setSettings(false)}>
            {t('Printwachtrij', 'Druckaufträge')}
          </button>
          <button aria-pressed={settings} type="button" onClick={() => setSettings(true)}>
            {t('Koppelingen', 'Verbindungen')}
          </button>
        </div>
        {settings ? <Readiness /> : <OrderDesk admin />}
      </main>
    </div>
  );
}
