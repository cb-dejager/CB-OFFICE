'use client';

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import CinematicGlobe from '@/components/CinematicGlobe';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Fingerprint, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { AskBraini } from '@/components/Braini';
import { LanguageMenu, Wordmark } from '@/components/BrandHeader';
import { AppLauncher, apps, AppIcon } from '@/components/Apps';
import { destination, useOffice } from '@/components/OfficeProvider';
import {
  passkeyError,
  passkeysSupported,
  registerWithPasskey,
  signInWithPasskey,
} from '@/lib/passkey-client';
import './login.css';

type AuthMode = 'login' | 'register';

const noSubscription = () => () => {};
const supportsPasskeys = () => passkeysSupported() && window.isSecureContext;

function AuthForm() {
  const { t, locale, de, user } = useOffice();
  const query = useSearchParams();
  const next = destination(query.get('next'));
  const selected = apps.find((app) => app.path === next) || (next.startsWith('/generator') ? apps[1] : null);
  const [mode, setMode] = useState<AuthMode>(query.get('mode') === 'register' ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const supported = useSyncExternalStore(noSubscription, supportsPasskeys, () => true);
  const redirectTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    };
  }, []);

  function chooseMode(value: AuthMode) {
    if (busy) return;
    setMode(value);
    setError('');
    setSuccess(false);
  }

  async function authenticate(event: FormEvent) {
    event.preventDefault();
    if (busy || success) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') await registerWithPasskey({ name: name.trim(), email: email.trim(), locale });
      else await signInWithPasskey();
      setSuccess(true);
      redirectTimer.current = window.setTimeout(() => window.location.replace(next), 550);
    } catch (reason) {
      setError(
        passkeyError(
          reason,
          'Passkey-aanmelding mislukt. Probeer opnieuw.',
          'Passkey-Anmeldung fehlgeschlagen. Versuche es erneut.',
          de,
        ),
      );
      setBusy(false);
    }
  }

  if (user && !user.demo && !success) {
    return (
      <div className="auth-box auth-existing">
        <span className="passkey-emblem">
          <Check size={25} />
        </span>
        <h1>{t('Je bent al ingelogd', 'Du bist bereits angemeldet')}</h1>
        <p>
          {t(
            'Ga direct verder naar je persoonlijke werkruimte.',
            'Gehe direkt zu deinem persönlichen Arbeitsbereich.',
          )}
        </p>
        <div className="auth-account">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </div>
        <Link href={next} className="cb-btn cb-btn-violet passkey-submit">
          {t('Verder naar Office', 'Weiter zu Office')} <ArrowRight size={18} />
        </Link>
      </div>
    );
  }

  return (
    <div className={`auth-box ${success ? 'auth-success' : ''}`}>
      {selected && (
        <div className="auth-next">
          <AppIcon name={selected.id} />
          {selected[locale]}
        </div>
      )}
      <div className="passkey-heading">
        <span className="passkey-emblem">
          <Fingerprint size={27} strokeWidth={1.55} />
        </span>
        <span className="passkey-kicker">
          <ShieldCheck size={13} /> WebAuthn · Passkey
        </span>
      </div>
      <h1>
        {mode === 'register'
          ? t('Je werkruimte. Jouw passkey.', 'Dein Arbeitsbereich. Dein Passkey.')
          : t('Welkom terug', 'Willkommen zurück')}
      </h1>
      <p>
        {mode === 'register'
          ? t(
              'Maak een veilig account zonder wachtwoord. Je apparaat bevestigt wie je bent.',
              'Erstelle ein sicheres Konto ohne Passwort. Dein Gerät bestätigt deine Identität.',
            )
          : t(
              'Log in met je gezicht, vingerafdruk, apparaatcode of beveiligingssleutel.',
              'Melde dich mit Gesicht, Fingerabdruck, Gerätecode oder Sicherheitsschlüssel an.',
            )}
      </p>

      <div className="auth-mode" role="tablist" aria-label={t('Accountkeuze', 'Kontoauswahl')}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => chooseMode('login')}
          disabled={busy}
        >
          {t('Inloggen', 'Anmelden')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          onClick={() => chooseMode('register')}
          disabled={busy}
        >
          {t('Nieuw account', 'Neues Konto')}
        </button>
      </div>

      <form onSubmit={authenticate}>
        {mode === 'register' && (
          <div className="passkey-fields">
            <label>
              {t('Volledige naam', 'Vollständiger Name')}
              <input
                autoComplete="name"
                value={name}
                required
                maxLength={180}
                disabled={busy || success}
                onChange={(event) => setName(event.target.value)}
                placeholder={t('Je naam', 'Dein Name')}
              />
            </label>
            <label>
              {t('E-mailadres', 'E-Mail-Adresse')}
              <input
                type="email"
                required
                autoComplete="email"
                maxLength={255}
                value={email}
                disabled={busy || success}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t('naam@voorbeeld.nl', 'name@beispiel.de')}
              />
              <small>
                {t(
                  'Alleen voor je account en bestelbevestigingen — niet om in te loggen.',
                  'Nur für Konto und Bestellbestätigungen — nicht zur Anmeldung.',
                )}
              </small>
            </label>
          </div>
        )}
        {mode === 'login' && (
          <div className="passkey-zero-fields">
            <KeyRound size={20} />
            <span>
              {t(
                'Geen e-mailadres of wachtwoord nodig. Kies de passkey van dit apparaat.',
                'Keine E-Mail oder Passwort nötig. Wähle den Passkey dieses Geräts.',
              )}
            </span>
          </div>
        )}
        {!supported && (
          <div className="auth-error" role="alert">
            {t(
              'Passkeys vereisen een actuele browser en HTTPS (of localhost).',
              'Passkeys benötigen einen aktuellen Browser und HTTPS (oder localhost).',
            )}
          </div>
        )}
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        <button className="cb-btn cb-btn-violet passkey-submit" disabled={busy || success || !supported}>
          {success ? (
            <Check size={19} />
          ) : busy ? (
            <LoaderCircle className="animate-spin" size={19} />
          ) : (
            <Fingerprint size={20} />
          )}
          {success
            ? t('Passkey bevestigd', 'Passkey bestätigt')
            : busy
              ? t('Bevestig op je apparaat…', 'Auf deinem Gerät bestätigen…')
              : mode === 'register'
                ? t('Passkey aanmaken', 'Passkey erstellen')
                : t('Inloggen met passkey', 'Mit Passkey anmelden')}
          {!busy && !success && <ArrowRight size={18} />}
        </button>
      </form>
      <div className="passkey-assurances">
        <span>
          <Check size={13} /> {t('Geen wachtwoord', 'Kein Passwort')}
        </span>
        <span>
          <Check size={13} /> {t('Geen codes', 'Keine Codes')}
        </span>
        <span>
          <Check size={13} /> {t('Alleen dit domein', 'Nur diese Domain')}
        </span>
      </div>
      <small className="passkey-privacy">
        {t(
          'Je gezicht of vingerafdruk blijft op je apparaat. Office krijgt geen biometrische gegevens.',
          'Gesicht oder Fingerabdruck bleiben auf deinem Gerät. Office erhält keine biometrischen Daten.',
        )}
        {mode === 'register' && (
          <>
            {' '}
            <Link href="/juridisch">{t('Privacy & voorwaarden', 'Datenschutz & AGB')}</Link>
          </>
        )}
      </small>
    </div>
  );
}

export default function LoginPage() {
  const { t } = useOffice();
  return (
    <div className="auth-site">
      <header className="site-width office-nav">
        <Wordmark />
        <div className="office-nav-end">
          <LanguageMenu />
          <AppLauncher compact />
        </div>
      </header>
      <main className="site-width auth-layout">
        <div className="auth-aside">
          <div className="auth-globe">
            <CinematicGlobe variant="auth" />
          </div>
          <h2>
            {t('Al je post.', 'Deine Post.')} <em>{t('Op één plek.', 'An einem Ort.')}</em>
          </h2>
          <p>
            {t(
              'Eén passkey voor brieven, documenten en afspraken in Nederland en Duitsland.',
              'Ein Passkey für Briefe, Dokumente und Termine in Deutschland und den Niederlanden.',
            )}
          </p>
        </div>
        <div className="auth-column">
          <Suspense
            fallback={
              <div className="auth-box auth-loading">
                <LoaderCircle className="animate-spin" />
              </div>
            }
          >
            <AuthForm />
          </Suspense>
          <div className="auth-bottom-nav">
            <Link href="/" className="auth-back">
              <ArrowLeft size={15} />
              {t('Terug naar Office', 'Zurück zu Office')}
            </Link>
            <AskBraini />
          </div>
        </div>
      </main>
    </div>
  );
}
