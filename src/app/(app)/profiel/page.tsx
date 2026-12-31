'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowUpRight,
  BookUser,
  Download,
  LogOut,
  Pencil,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useOffice } from '@/components/OfficeProvider';
import { AddressEditor } from '@/components/AddressBook';
import { PasskeySettings } from '@/components/PasskeySettings';
import { InboxSettings } from '@/components/InboxSettings';
import { PremiumSettings } from '@/components/PremiumSettings';
import { BrainiMemorySettings } from '@/components/BrainiMemory';
import { addressOf } from '@/lib/office';
import { api, Loading, Modal, PageHead, useList, RequestError } from '@/components/UI';

export default function ProfilePage() {
  const { user, t, de, locale, changeLanguage } = useOffice();
  const { items, loading, failed, reload } = useList('profiles');
  const sender = items.find((item) => item.isDefault) || items[0];
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const magic = t('VERWIJDEREN', 'LÖSCHEN');
  function close() {
    setOpen('');
    setError('');
    setConfirm('');
  }
  async function change(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      if (open === 'delete') {
        await api('privacy/delete', 'POST', { confirm });
        window.location.replace('/');
      } else {
        const choice = form.get('locale') === 'de' ? 'de' : 'nl';
        await api('auth/me', 'PUT', { name: form.get('name'), locale: choice });
        changeLanguage(choice);
        window.location.reload();
      }
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof RequestError && err.status === 409
          ? t(
              'Er loopt nog een bestelling. Rond deze eerst af of neem contact op met support.',
              'Eine Bestellung läuft noch. Schließe sie zuerst ab oder kontaktiere den Support.',
            )
          : t('Actie mislukt. Probeer opnieuw.', 'Aktion fehlgeschlagen. Erneut versuchen.'),
      );
    }
  }
  return (
    <>
      <PageHead
        title={t('Mijn gegevens', 'Meine Daten')}
        sub={t('Je account, afzender en privacy.', 'Konto, Absender und Datenschutz.')}
      >
        <button
          className="cb-btn cb-btn-ghost"
          onClick={async () => {
            await api('auth/logout', 'POST');
            window.location.replace('/');
          }}
        >
          <LogOut size={16} />
          {t('Uitloggen', 'Abmelden')}
        </button>
      </PageHead>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="cb-card flex min-w-0 flex-col gap-2 p-6">
          <h2 className="section-label">
            <UserRound size={19} />
            {t('Mijn account', 'Mein Konto')}
          </h2>
          <b className="wrap-anywhere">{user?.name}</b>
          <p className="mb-3 text-sm wrap-anywhere text-mute">{user?.email}</p>
          <p className="mb-4 text-sm text-mute">{t('Taal: Nederlands', 'Sprache: Deutsch')}</p>
          <button
            type="button"
            disabled={user?.demo}
            className="cb-btn cb-btn-ghost mt-auto self-start"
            onClick={() => setOpen('account')}
          >
            <Pencil size={14} />
            {user?.demo ? t('Demo-account', 'Demo-Konto') : t('Account bewerken', 'Konto bearbeiten')}
          </button>
        </section>
        <section className="cb-card flex min-w-0 flex-col gap-2 p-6">
          <h2 className="section-label">
            <BookUser size={19} />
            {t('Standaardafzender', 'Standardabsender')}
          </h2>
          {loading || failed ? (
            <Loading failed={failed} retry={reload} />
          ) : (
            <>
              <b className="wrap-anywhere">{sender?.fullName || user?.name}</b>
              <p className="mb-4 text-sm wrap-anywhere whitespace-pre-line text-mute">
                {(sender && addressOf(sender)) ||
                  t('Nog geen adres ingevuld.', 'Noch keine Adresse angegeben.')}
              </p>
              <div className="button-row mt-auto">
                <button className="cb-btn cb-btn-ghost" onClick={() => setOpen('profile')}>
                  <Pencil size={14} />
                  {t('Bewerken', 'Bearbeiten')}
                </button>
                <Link href="/clienten" className="mini-link">
                  {t('Alle profielen', 'Alle Profile')}
                  <ArrowUpRight size={16} />
                </Link>
              </div>
            </>
          )}
        </section>
        <section className="cb-card p-6 md:col-span-2">
          <PasskeySettings />
        </section>
        <section className="md:col-span-2">
          <PremiumSettings />
        </section>
        <section className="md:col-span-2">
          <InboxSettings />
        </section>
        <section className="md:col-span-2">
          <BrainiMemorySettings />
        </section>
        <section className="cb-card p-6 md:col-span-2">
          <h2 className="section-label">
            <ShieldCheck size={20} />
            {t('Gegevens & privacy', 'Daten & Datenschutz')}
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-mute">
            {t(
              'Download een kopie van je accountgegevens, profielen, documenten, eerdere versies, contacten, taken en bestellingen.',
              'Lade eine Kopie deiner Kontodaten, Profile, Dokumente, frühere Versionen, Kontakte, Aufgaben und Bestellungen herunter.',
            )}
          </p>
          <div className="button-row my-5">
            <a className="cb-btn cb-btn-ink" href="/api/privacy/export" download>
              <Download size={15} />
              {t('Exporteer gegevens', 'Daten exportieren')}
            </a>
            <Link href="/juridisch" className="mini-link">
              {t('Privacyverklaring', 'Datenschutzerklärung')} <ArrowUpRight size={15} />
            </Link>
          </div>
          {!user?.demo && (
            <div className="border-t pt-5">
              <button
                className="inline-flex items-center gap-2 text-sm font-bold text-danger"
                onClick={() => setOpen('delete')}
              >
                <Trash2 size={15} />
                {t('Account verwijderen', 'Konto löschen')}
              </button>
            </div>
          )}
        </section>
      </div>
      {open === 'profile' && <AddressEditor sender primary entry={sender} onSaved={reload} onClose={close} />}
      {(open === 'delete' || open === 'account') && (
        <Modal
          title={
            open === 'delete'
              ? t('Account definitief verwijderen', 'Konto endgültig löschen')
              : t('Account bewerken', 'Konto bearbeiten')
          }
          onClose={close}
        >
          <form onSubmit={change}>
            {open === 'delete' ? (
              <>
                <p className="mb-4 text-sm leading-relaxed text-mute">
                  {t(
                    'Je verliest toegang tot je account en alle bijbehorende gegevens: brieven, contacten, inbox, passkeys, Braini-geheugen en je archief. Betaalde of verzonden bestellingen blijven als financiële regel bewaard (ordernummer, bedrag en datum, zonder naam, adres of brieftekst), omdat de boekhouding ze zeven jaar moet kunnen aantonen. Dit kun je niet terugdraaien.',
                    'Du verlierst den Zugang zu deinem Konto und allen zugehörigen Daten: Briefe, Kontakte, Postfach, Passkeys, Braini-Gedächtnis und dein Archiv. Bezahlte oder versendete Bestellungen bleiben als Finanzbeleg erhalten (Bestellnummer, Betrag und Datum, ohne Name, Adresse oder Brieftext), weil die Buchhaltung sie sieben Jahre nachweisen muss. Das lässt sich nicht rückgängig machen.',
                  )}
                </p>
                <label className="form-label">
                  {de ? `Bestätige mit ${magic}` : `Bevestig met ${magic}`}
                  <input
                    required
                    autoComplete="off"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <div className="grid gap-4">
                <label className="form-label">
                  {t('Naam', 'Name')}
                  <input name="name" required defaultValue={user?.name} maxLength={130} />
                </label>
                <label className="form-label">
                  {t('Taal', 'Sprache')}
                  <select name="locale" defaultValue={locale}>
                    <option value="nl">Nederlands</option>
                    <option value="de">Deutsch</option>
                  </select>
                </label>
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="cb-btn cb-btn-ghost" onClick={close}>
                {t('Annuleren', 'Abbrechen')}
              </button>
              <button
                className={`cb-btn ${open === 'delete' ? 'cb-btn-danger' : 'cb-btn-violet'}`}
                disabled={busy || (open === 'delete' && confirm !== magic)}
              >
                {open === 'delete' ? t('Verwijderen', 'Löschen') : t('Opslaan', 'Speichern')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
