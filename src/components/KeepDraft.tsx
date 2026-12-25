'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, FileText, Fingerprint, KeyRound, LoaderCircle, LockKeyhole } from 'lucide-react';
import type { Draft } from '@/lib/drafts';
import { passkeyError, registerWithPasskey, signInWithPasskey, type PasskeyAccount } from '@/lib/passkey-client';
import { useOffice } from './OfficeProvider';
import { Modal } from './UI';

/** Keeps the editor mounted while a real WebAuthn ceremony creates the session. */
export function KeepDraft({ letter, method, close }: { letter: Draft; method: string | null; close: () => void }) {
  const { t, locale, de, user } = useOffice();
  const [register, setRegister] = useState(true);
  const [account, setAccount] = useState<PasskeyAccount | undefined>(user && !user.demo ? user : undefined);
  const [name, setName] = useState(letter.senderName);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      let owner = account;
      if (!owner) {
        const result = register
          ? await registerWithPasskey({ name: name.trim(), email: email.trim(), locale })
          : await signInWithPasskey();
        owner = result.user;
        setAccount(owner);
      }
      const verify = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!verify.ok || (await verify.json()).user?.id !== owner.id) {
        setAccount(undefined);
        throw new Error(t('De sessie kon niet worden bevestigd. Sta cookies toe en probeer opnieuw.', 'Die Sitzung konnte nicht bestätigt werden. Aktiviere Cookies und versuche es erneut.'));
      }
      const response = await fetch('/api/letters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...letter,
          privateOwner: owner.id,
          contactId: '',
          profileId: '',
          senderName: letter.signature ? letter.senderName : letter.senderName.trim() || owner.name,
        }),
      });
      if (!response.ok) throw new Error(t('De brief kon niet worden opgeslagen. Probeer opnieuw.', 'Der Brief konnte nicht gespeichert werden. Versuche es erneut.'));
      const data = await response.json();
      window.location.replace(`/brieven/${data.letter.id}${method === 'registered' ? '?method=registered' : ''}`);
    } catch (reason) {
      setError(passkeyError(reason, 'Nog niet opgeslagen. Je tekst staat nog in de editor.', 'Noch nicht gespeichert. Dein Text ist noch im Editor.', de));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Bewaar je brief', 'Brief speichern')} onClose={() => { if (!busy) close(); }}>
      <div className="keep-draft-summary">
        <FileText size={21} />
        <div><b>{letter.subject || letter.title || t('Nieuwe brief', 'Neuer Brief')}</b><small>{letter.locale.toUpperCase()}{letter.recipientName ? ' · ' + letter.recipientName : ''}</small></div>
      </div>
      <p className="mb-5 text-sm leading-relaxed text-mute">
        {t('Bewaar je concept met je passkey in je eigen account. De originele scan wordt niet opgeslagen.', 'Speichere den Entwurf mit deinem Passkey in deinem Konto. Der Originalscan wird nicht gespeichert.')}
      </p>
      {!account && (
        <div className="pill-list">
          <button type="button" aria-pressed={register} onClick={() => { setRegister(true); setError(''); }}>{t('Nieuw account', 'Neues Konto')}</button>
          <button type="button" aria-pressed={!register} onClick={() => { setRegister(false); setError(''); }}>{t('Inloggen', 'Anmelden')}</button>
        </div>
      )}
      <form onSubmit={submit} className="grid gap-4">
        {account ? (
          <p className="flex items-center gap-2 text-sm font-bold wrap-anywhere"><LockKeyhole size={16} className="shrink-0 text-brand" />{account.email}</p>
        ) : register ? (
          <>
            <label className="form-label">{t('Volledige naam', 'Vollständiger Name')}
              <input required name="name" autoComplete="name" maxLength={180} value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="form-label">{t('E-mailadres', 'E-Mail-Adresse')}
              <input required name="email" type="email" autoComplete="email" maxLength={255} value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
          </>
        ) : (
          <p className="notice flex items-center gap-3"><KeyRound size={19} className="shrink-0" />{t('Geen velden nodig. Bevestig met de passkey op dit apparaat.', 'Keine Felder nötig. Bestätige mit dem Passkey auf diesem Gerät.')}</p>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" disabled={busy} className="cb-btn cb-btn-violet min-h-12">
          {busy ? <LoaderCircle className="animate-spin" size={17} /> : <Fingerprint size={18} />}
          {account ? t('Opslaan en verder', 'Speichern und weiter') : register ? t('Passkey maken en opslaan', 'Passkey erstellen und speichern') : t('Passkey bevestigen en opslaan', 'Passkey bestätigen und speichern')}
          {!busy && <ArrowRight size={16} />}
        </button>
        <Link target="_blank" className="mini-link justify-self-center" href="/juridisch">{t('Privacy & voorwaarden', 'Datenschutz & AGB')}</Link>
      </form>
    </Modal>
  );
}
