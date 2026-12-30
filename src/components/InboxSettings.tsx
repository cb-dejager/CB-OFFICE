'use client';

import { useEffect, useState } from 'react';
import { Check, Inbox, LoaderCircle, Mail } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { api, RequestError } from './UI';

type InboxState =
  | { configured: boolean; status: 'none' }
  | { configured: boolean; status: 'pending' | 'active' | 'suspended'; handle: string | null; email: string | null };

export function InboxSettings() {
  const { t } = useOffice();
  const [state, setState] = useState<InboxState | null>(null);
  const [failed, setFailed] = useState(false);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<InboxState>('inbox')
      .then((data) => {
        setState(data);
        if ('handle' in data && data.handle) setHandle(data.handle);
      })
      .catch(() => setFailed(true));
  }, []);

  async function activate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api<{ email: string }>('inbox', 'POST', { handle });
      setState({ configured: true, status: 'active', handle, email: data.email });
    } catch (err) {
      setError(
        err instanceof RequestError && err.status === 409
          ? t('Die naam is al in gebruik of je inbox is al actief.', 'Dieser Name ist bereits vergeben oder deine Inbox ist schon aktiv.')
          : err instanceof RequestError && err.status === 400
            ? t('Alleen kleine letters en cijfers, maximaal 6 tekens. Geen gereserveerde namen.', 'Nur Kleinbuchstaben und Ziffern, maximal 6 Zeichen. Keine reservierten Namen.')
            : err instanceof RequestError && err.status === 403
              ? t('Inbox is beschikbaar vanaf een actief abonnement.', 'Die Inbox ist ab einem aktiven Abo verfügbar.')
              : t('Aanmaken is niet gelukt. Probeer het later opnieuw.', 'Erstellen fehlgeschlagen. Bitte später erneut versuchen.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cb-card flex flex-col gap-3 p-6">
      <h2 className="section-label">
        <Inbox size={19} />
        {t('Mijn inbox', 'Mein Postfach')}
      </h2>
      <p className="max-w-2xl text-sm leading-relaxed text-mute">
        {t(
          'Betalende klanten krijgen een eigen adres op het maildomein van Office (max 6 tekens, bijvoorbeeld jank@in.domein.nl). De inbox wordt aangemaakt zodra je abonnement actief is.',
          'Zahlende Kunden bekommen eine eigene Adresse auf der Office-Mail-Domain (max. 6 Zeichen, z. B. jank@in.domain.de). Das Postfach wird erstellt, sobald dein Abo aktiv ist.',
        )}
      </p>

      {failed && (
        <p className="text-sm text-mute" role="status">
          {t('Inbox-status kan niet geladen worden.', 'Der Postfach-Status kann nicht geladen werden.')}
        </p>
      )}

      {!failed && !state && (
        <p className="flex items-center gap-2 text-sm text-mute" role="status">
          <LoaderCircle className="animate-spin text-brand" size={16} />
          {t('Laden…', 'Laden…')}
        </p>
      )}

      {state?.status === 'none' && (
        <p className="text-sm text-mute">
          {t('Nog geen actief abonnement. Na betaling kun je hier je handle kiezen.', 'Noch kein aktives Abo. Nach der Zahlung wählst du hier deinen Namen.')}
        </p>
      )}

      {state?.status === 'suspended' && (
        <p className="cb-chip cb-chip-warn inline-flex w-fit items-center gap-2" style={{ alignSelf: 'flex-start' }}>
          {t('Abonnement inactief — inbox opgeschort. Mail blijft bewaard.', 'Abo inaktiv — Postfach pausiert. Mails bleiben erhalten.')}
        </p>
      )}

      {state?.status === 'active' && state.email && (
        <p className="cb-chip cb-chip-ok inline-flex w-fit items-center gap-2" style={{ alignSelf: 'flex-start' }}>
          <Mail size={15} aria-hidden="true" />
          <a className="hover:underline" href={`mailto:${state.email}`}>{state.email}</a>
          <Check size={14} aria-hidden="true" />
        </p>
      )}

      {state?.status === 'pending' && (
        <form onSubmit={activate} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="cb-field grow" htmlFor="inbox-handle">
            <span className="cb-field-label">{t('Jouw handle (a-z0-9, max 6)', 'Dein Kürzel (a-z0-9, max. 6)')}</span>
            <input
              id="inbox-handle"
              className="w-full"
              value={handle}
              maxLength={6}
              pattern="[a-z0-9]{1,6}"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="jank"
              onChange={(e) => setHandle(e.target.value.toLowerCase())}
              required
            />
            {error && (
              <span className="cb-field-error" role="alert">
                {error}
              </span>
            )}
          </label>
          <button type="submit" className="cb-btn cb-btn-violet" disabled={busy || handle.length === 0}>
            {busy ? t('Aanmaken…', 'Erstellen…') : t('Activeer inbox', 'Postfach aktivieren')}
          </button>
        </form>
      )}
    </section>
  );
}
