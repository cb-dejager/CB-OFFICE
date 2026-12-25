'use client';

import { useEffect, useState } from 'react';
import { Check, Fingerprint, KeyRound, LoaderCircle, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { addPasskeyToAccount, passkeyError } from '@/lib/passkey-client';
import { Confirm } from './UI';
import { useOffice } from './OfficeProvider';

type Credential = {
  id: string;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

async function fetchKeys(signal?: AbortSignal) {
  const response = await fetch('/api/auth/passkeys', { cache: 'no-store', signal });
  if (!response.ok) throw new Error('load');
  const data = (await response.json()) as { passkeys: Credential[] };
  return data.passkeys;
}

export function PasskeySettings() {
  const { t, de, locale } = useOffice();
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revoke, setRevoke] = useState<Credential | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchKeys(controller.signal)
      .then(setCredentials)
      .catch(() => {
        if (!controller.signal.aborted)
          setError(de ? 'Passkeys konnten nicht geladen werden.' : 'Passkeys laden is mislukt.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [de]);

  async function add() {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await addPasskeyToAccount();
      setCredentials(await fetchKeys());
      setNotice(
        t(
          'Nieuwe passkey gekoppeld. Je kunt die nu gebruiken om in te loggen.',
          'Neuer Passkey verknüpft. Du kannst ihn jetzt zur Anmeldung verwenden.',
        ),
      );
    } catch (reason) {
      setError(
        passkeyError(reason, 'Passkey toevoegen is mislukt.', 'Passkey konnte nicht hinzugefügt werden.', de),
      );
    } finally {
      setBusy(false);
    }
  }

  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'nl-NL', { dateStyle: 'medium' }).format(
          new Date(value),
        )
      : t('Nog niet gebruikt', 'Noch nicht verwendet');

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="section-label">
            <KeyRound size={20} />
            {t('Passkeys & apparaten', 'Passkeys & Geräte')}
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-mute">
            {t(
              'Koppel een tweede apparaat of beveiligingssleutel als hersteloptie. Je logt alleen in met een passkey.',
              'Verknüpfe ein zweites Gerät oder einen Sicherheitsschlüssel zur Wiederherstellung. Du meldest dich nur per Passkey an.',
            )}
          </p>
        </div>
        <button type="button" className="cb-btn cb-btn-violet" onClick={add} disabled={busy || loading}>
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />}
          {t('Passkey toevoegen', 'Passkey hinzufügen')}
        </button>
      </div>
      <div className="mt-5 grid gap-3" aria-live="polite">
        {loading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-mute">
            <LoaderCircle size={18} className="animate-spin" />
            {t('Passkeys laden…', 'Passkeys werden geladen…')}
          </div>
        ) : (
          credentials.map((credential) => (
            <article
              key={credential.id}
              className="flex flex-wrap items-center gap-3 rounded-2xl border bg-canvas p-4"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                <Fingerprint size={21} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-sm">{credential.name}</b>
                  <span className="cb-chip">
                    {credential.backedUp
                      ? t('Gesynchroniseerd', 'Synchronisiert')
                      : t('Apparaatgebonden', 'Gerätegebunden')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-mute">
                  {t('Toegevoegd', 'Hinzugefügt')}: {date(credential.createdAt)} ·{' '}
                  {t('Laatst gebruikt', 'Zuletzt verwendet')}: {date(credential.lastUsedAt)}
                </p>
              </div>
              <button
                type="button"
                className="icon-ctrl"
                disabled={credentials.length <= 1 || busy}
                title={
                  credentials.length <= 1
                    ? t('Je laatste passkey blijft altijd actief', 'Dein letzter Passkey bleibt immer aktiv')
                    : t('Passkey intrekken', 'Passkey widerrufen')
                }
                aria-label={t('Passkey intrekken', 'Passkey widerrufen')}
                onClick={() => setRevoke(credential)}
              >
                <Trash2 size={16} />
              </button>
            </article>
          ))
        )}
      </div>
      {notice && (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-ok" role="status">
          <Check size={16} />
          {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-mute">
        <ShieldCheck size={15} className="mt-0.5 shrink-0" />
        {t(
          'Alleen publieke sleutels worden opgeslagen. Je biometrie en private sleutel blijven bij je passkey-provider.',
          'Nur öffentliche Schlüssel werden gespeichert. Biometrie und privater Schlüssel bleiben bei deinem Passkey-Anbieter.',
        )}
      </p>
      {revoke && (
        <Confirm
          name={revoke.name}
          onClose={() => setRevoke(null)}
          onAccept={async () => {
            const response = await fetch(`/api/auth/passkeys/${encodeURIComponent(revoke.id)}`, {
              method: 'DELETE',
            });
            if (!response.ok) throw new Error('revoke');
            setCredentials(await fetchKeys());
            setNotice(t('Passkey ingetrokken.', 'Passkey widerrufen.'));
          }}
        />
      )}
    </div>
  );
}
