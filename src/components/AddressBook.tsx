'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, BookUser, Check, Mail, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { Flag } from './BrandHeader';
import { api, PageHead, Confirm, Empty, Modal, Loading, useList } from './UI';
import { addressOf, type Contact, type Profile } from '@/lib/office';
import './library.css';

type Item = Profile | Contact;
const titleOf = (entry: Item) => ('fullName' in entry ? entry.fullName : entry.organization || entry.name);

export function AddressEditor({
  sender,
  entry,
  onClose,
  onSaved,
  primary = false,
}: {
  sender: boolean;
  entry?: Item;
  onClose: () => void;
  onSaved: () => Promise<void>;
  primary?: boolean;
}) {
  const { t, de, user } = useOffice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saved = entry && 'fullName' in entry ? entry : undefined;
  const contact = entry && 'name' in entry ? entry : undefined;
  const title = sender
    ? entry
      ? t('Profiel bewerken', 'Profil bearbeiten')
      : t('Nieuw profiel', 'Neues Profil')
    : entry
      ? t('Contact bewerken', 'Kontakt bearbeiten')
      : t('Nieuw contact', 'Neuer Kontakt');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(false);
    try {
      await api(`${sender ? 'profiles' : 'contacts'}${entry ? '/' + entry.id : ''}`, entry ? 'PUT' : 'POST', {
        ...values,
        isDefault: primary || !!values.isDefault,
      });
      await onSaved();
      onClose();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="field-grid">
          {sender ? (
            <>
              <label className="form-label">
                {t('Profielnaam', 'Profilname')} *
                <input
                  name="label"
                  required
                  maxLength={90}
                  defaultValue={saved?.label || (primary ? t('Mijn profiel', 'Mein Profil') : '')}
                  placeholder={t('Privé of zakelijk', 'Privat oder geschäftlich')}
                />
              </label>
              <label className="form-label">
                {t('Volledige naam', 'Vollständiger Name')} *
                <input
                  name="fullName"
                  required
                  maxLength={110}
                  autoComplete="name"
                  defaultValue={saved?.fullName || (primary ? user?.name : '')}
                />
              </label>
            </>
          ) : (
            <>
              <label className="form-label">
                {t('Naam', 'Name')} *
                <input name="name" required maxLength={110} defaultValue={contact?.name || ''} />
              </label>
              <label className="form-label">
                {t('Organisatie', 'Organisation')}
                <input name="organization" maxLength={110} defaultValue={contact?.organization || ''} />
              </label>
            </>
          )}
          <label className="form-label">
            {t('Straat en huisnummer', 'Straße und Hausnummer')}
            <input name="address" maxLength={95} defaultValue={entry?.address || ''} />
          </label>
          <label className="form-label">
            {t('Land', 'Land')}
            <select name="country" defaultValue={entry?.country || (de ? 'DE' : 'NL')}>
              <option value="NL">{t('Nederland', 'Niederlande')}</option>
              <option value="DE">{t('Duitsland', 'Deutschland')}</option>
            </select>
          </label>
          <label className="form-label">
            {t('Postcode', 'Postleitzahl')}
            <input name="postalCode" maxLength={12} defaultValue={entry?.postalCode || ''} />
          </label>
          <label className="form-label">
            {t('Plaats', 'Ort')}
            <input name="city" maxLength={55} defaultValue={entry?.city || ''} />
          </label>
          <label className="form-label">
            {t('E-mailadres', 'E-Mail-Adresse')}
            <input
              type="email"
              name="email"
              maxLength={254}
              defaultValue={entry?.email || (primary ? user?.email : '')}
            />
          </label>
          <label className="form-label">
            {t('Telefoon', 'Telefon')}
            <input type="tel" name="phone" maxLength={50} defaultValue={entry?.phone || ''} />
          </label>
          {sender ? (
            <>
              <label className="form-label">
                IBAN
                <input name="iban" autoComplete="off" maxLength={34} defaultValue={saved?.iban || ''} />
              </label>
              <label className="form-label">
                {t('Geboortedatum', 'Geburtsdatum')}
                <input name="dob" type="date" defaultValue={saved?.dob || ''} />
              </label>
              <label className="form-label">
                {t('KvK / fiscaal nummer', 'Handelsregister / Steuernummer')}
                <input name="kvk" maxLength={20} defaultValue={saved?.kvk || ''} />
              </label>
              {!primary && (
                <label className="flex items-center gap-2 self-end pb-3 text-sm font-bold">
                  <input type="checkbox" name="isDefault" defaultChecked={!!saved?.isDefault} />
                  {t('Standaardafzender', 'Standardabsender')}
                </label>
              )}
            </>
          ) : (
            <label className="form-label form-span">
              {t('Notities', 'Notizen')}
              <textarea name="notes" rows={2} maxLength={3000} defaultValue={contact?.notes || ''} />
            </label>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {t('Controleer de gegevens en probeer het opnieuw.', 'Prüfe die Angaben und versuche es erneut.')}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onClose} className="cb-btn cb-btn-ghost">
            {t('Annuleren', 'Abbrechen')}
          </button>
          <button disabled={busy} className="cb-btn cb-btn-violet">
            <Check size={16} />
            {entry ? t('Opslaan', 'Speichern') : t('Aanmaken', 'Erstellen')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AddressBook({ sender = false }: { sender?: boolean }) {
  const { t } = useOffice();
  const kind = sender ? 'profiles' : 'contacts';
  const { items, loading, failed, reload } = useList(kind);
  const [editor, setEditor] = useState<Item | 'new'>();
  const [remove, setRemove] = useState<Item>();
  const [query, setQuery] = useState('');
  const filtered = items.filter((item) =>
    [titleOf(item), 'name' in item ? item.name : item.label, item.city, item.email, item.address]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const title = sender ? t('Cliënten', 'Mandanten') : t('Contacten', 'Kontakte');
  const desc = sender
    ? t(
        'Kies een afzenderprofiel voor jezelf of een cliënt.',
        'Absenderprofile für dich oder deine Mandanten.',
      )
    : t(
        'Bewaar de adressen van mensen en organisaties.',
        'Verwalte die Adressen von Personen und Organisationen.',
      );
  return (
    <>
      <PageHead title={title} sub={desc}>
        <button className="cb-btn cb-btn-violet" onClick={() => setEditor('new')}>
          <Plus size={17} />
          {sender ? t('Nieuw profiel', 'Neues Profil') : t('Nieuw contact', 'Neuer Kontakt')}
        </button>
      </PageHead>
      <div className="search-row">
        <div className="flex-field">
          <Search size={17} />
          <input
            type="search"
            value={query}
            aria-label={t('Zoeken', 'Suchen')}
            placeholder={t(
              'Zoek op naam, plaats of e-mailadres',
              'Nach Name, Ort oder E-Mail-Adresse suchen',
            )}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {loading || failed ? (
        <Loading failed={failed} retry={reload} />
      ) : !filtered.length ? (
        <div className="cb-card">
          <Empty
            icon={sender ? UserRound : BookUser}
            title={
              query
                ? t('Geen resultaten', 'Keine Treffer')
                : sender
                  ? t('Nog geen profielen', 'Noch keine Profile')
                  : t('Nog geen contacten', 'Noch keine Kontakte')
            }
          />
        </div>
      ) : (
        <div className="library-grid">
          {filtered.map((item) => (
            <article className="cb-card library-card" key={item.id}>
              <div className="library-info">
                <span className="soft-icon">{titleOf(item).slice(0, 2).toUpperCase()}</span>
                <Flag country={item.country || 'NL'} />
                <span className="max-w-[50%] truncate">
                  {'label' in item ? item.label : item.organization ? item.name : ''}
                </span>
                {'isDefault' in item && item.isDefault && (
                  <span className="cb-chip cb-chip-violet ml-auto">{t('Standaard', 'Standard')}</span>
                )}
              </div>
              <div className="library-copy">
                <h2>{titleOf(item)}</h2>
                <p className="whitespace-pre-line">{addressOf(item)}</p>
                <p>{[item.email, item.phone].filter(Boolean).join(' · ')}</p>
                {'notes' in item && item.notes && <p>{item.notes}</p>}
              </div>
              <div className="library-actions">
                <Link
                  href={`/brieven/nieuw?${sender ? 'profile' : 'recipient'}=${item.id}`}
                  className="mini-link mr-auto"
                >
                  <Mail size={15} />
                  {t('Brief maken', 'Brief schreiben')} <ArrowUpRight size={13} />
                </Link>
                <button
                  className="icon-ctrl"
                  onClick={() => setEditor(item)}
                  title={t('Bewerken', 'Bearbeiten')}
                  aria-label={t('Bewerken', 'Bearbeiten')}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="icon-ctrl trash"
                  onClick={() => setRemove(item)}
                  title={t('Verwijderen', 'Löschen')}
                  aria-label={t('Verwijderen', 'Löschen')}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {editor && (
        <AddressEditor
          sender={sender}
          entry={editor === 'new' ? undefined : editor}
          onSaved={reload}
          onClose={() => setEditor(undefined)}
        />
      )}
      {remove && (
        <Confirm
          name={titleOf(remove)}
          onClose={() => setRemove(undefined)}
          onAccept={async () => {
            await api(`${kind}/${remove.id}`, 'DELETE');
            await reload();
          }}
        />
      )}
    </>
  );
}
