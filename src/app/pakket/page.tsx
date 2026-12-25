'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Barcode,
  LoaderCircle,
  LockKeyhole,
  LocateFixed,
  Search,
} from 'lucide-react';
import { BrandFooter, BrandHeader, Flag } from '@/components/BrandHeader';
import { useOffice, signInLink } from '@/components/OfficeProvider';
import { trackingLink } from '@/lib/post';
import './tracking.css';

type Channel = 'office' | 'nl' | 'de';
export default function ParcelPage() {
  const { t, de, user } = useOffice();
  const router = useRouter();
  const [channel, setChannel] = useState<Channel>(user ? 'office' : de ? 'de' : 'nl');
  const [code, setCode] = useState('');
  const [zip, setZip] = useState('');
  const [country, setCountry] = useState('NL');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const office = channel === 'office';
  const nl = channel === 'nl';
  const options = [
    { id: 'office', name: 'Office' },
    { id: 'nl', name: 'PostNL' },
    { id: 'de', name: 'DHL / DE' },
  ] as const;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const barcode = code.replace(/\s+/g, '').toUpperCase();
    const postal = zip.replace(/\s+/g, '').toUpperCase();
    if (office) {
      if (!/^CBO-[A-Z\d-]{5,24}$/.test(barcode)) {
        setError(
          t(
            'Vul je volledige bestelnummer in, inclusief CBO-.',
            'Gib die vollständige Bestellnummer mit CBO- ein.',
          ),
        );
        return;
      }
      setBusy(true);
      try {
        const response = await fetch('/api/orders/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ number: barcode }),
        });
        if (!response.ok) {
          setError(
            t(
              'We vonden geen bestelling met dit nummer in jouw account.',
              'Unter dieser Nummer gibt es keine Bestellung in deinem Konto.',
            ),
          );
          return;
        }
        const { id } = await response.json();
        router.push(`/bestellingen/${id}`);
      } catch {
        setError(t('Controleer je verbinding en probeer het opnieuw.', 'Bitte prüfe deine Verbindung.'));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (
      !/^[A-Z0-9-]{5,45}$/.test(barcode) ||
      (nl && !(country === 'NL' ? /^[1-9]\d{3}[A-Z]{2}$/ : /^\d{5}$/).test(postal))
    ) {
      setError(
        t('Controleer de verzendcode en eventuele postcode.', 'Bitte prüfe die Sendungsnummer und die PLZ.'),
      );
      return;
    }
    const target = nl
      ? `https://jouw.postnl.nl/track-and-trace/${encodeURIComponent(barcode)}-${country}-${postal}`
      : trackingLink('DE', barcode, '');
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }
  return (
    <div className="tracking-site">
      <BrandHeader active="/pakket" home />
      <main className="site-width track-layout">
        <div className="track-copy">
          <span className="track-label">
            <LocateFixed size={16} /> Track & trace
          </span>
          <h1>
            {t('Volg je ', 'Verfolge deine ')}
            <em>{t('post.', 'Post.')}</em>
          </h1>
          <p>
            {t(
              'Bekijk de status van je Office-bestelling of volg een aangetekende brief of pakket bij de vervoerder.',
              'Sieh den Status deiner Office-Bestellung oder verfolge ein Einschreiben oder Paket beim Versanddienst.',
            )}
          </p>
          <div className="track-control">
            <div role="group" aria-label={t('Kies een dienst', 'Dienst auswählen')} className="tracking-tabs">
              {options.map(({ id, name }) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => {
                    setChannel(id);
                    setCode('');
                    setError('');
                  }}
                  aria-pressed={channel === id}
                >
                  {id === 'office' ? (
                    <Image src="/brand/office.svg" width={19} height={19} alt="" />
                  ) : (
                    <Flag country={id} />
                  )}{' '}
                  {name}
                </button>
              ))}
            </div>
            {office && !user ? (
              <div className="track-auth">
                <p>
                  {t(
                    'Log in om je brieven en de voortgang in de printkamer te zien. Alleen jij hebt toegang tot je bestellingen.',
                    'Melde dich an, um deine Briefe und den Fortschritt im Druckraum zu sehen. Nur du hast Zugriff auf deine Bestellungen.',
                  )}
                </p>
                <Link className="cb-btn cb-btn-violet" href={signInLink('/pakket')}>
                  <LockKeyhole size={16} />
                  {t('Inloggen bij Office', 'Bei Office anmelden')}
                </Link>
              </div>
            ) : (
              <form onSubmit={submit}>
                <label>
                  {office ? t('Bestelnummer', 'Bestellnummer') : t('Track & trace-code', 'Sendungsnummer')}
                  <span className="track-field">
                    <Barcode size={19} />
                    <input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      required
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        office ? 'CBO-…' : t('Code van je verzendbewijs', 'Nummer auf dem Einlieferungsbeleg')
                      }
                      maxLength={45}
                    />
                  </span>
                </label>
                {nl && (
                  <div className="track-address">
                    <label>
                      {t('Bestemming', 'Zielland')}
                      <select value={country} onChange={(e) => setCountry(e.target.value)}>
                        <option value="NL">{t('Nederland', 'Niederlande')}</option>
                        <option value="DE">{t('Duitsland', 'Deutschland')}</option>
                      </select>
                    </label>
                    <label>
                      {t('Postcode ontvanger', 'Empfänger-PLZ')}
                      <input
                        required
                        maxLength={8}
                        autoComplete="off"
                        value={zip}
                        placeholder={country === 'NL' ? '1234 AB' : '10115'}
                        onChange={(e) => setZip(e.target.value)}
                      />
                    </label>
                  </div>
                )}
                {error && <p role="alert">{error}</p>}
                <button className="cb-btn cb-btn-violet" type="submit" disabled={busy}>
                  {busy ? (
                    <LoaderCircle className="animate-spin" size={17} />
                  ) : office ? (
                    <Search size={16} />
                  ) : null}
                  {office
                    ? t('Bestelling zoeken', 'Bestellung suchen')
                    : t('Volgen bij ', 'Verfolgen bei ') + (nl ? 'PostNL' : 'DHL')}
                  {!office && <ArrowUpRight size={17} />}
                </button>
                {!office && (
                  <small>
                    {t(
                      'Je gaat naar de vervoerder. Office bewaart je code niet.',
                      'Du wirst weitergeleitet. Office speichert den Code nicht.',
                    )}
                  </small>
                )}
              </form>
            )}
          </div>
          <Link href={user ? '/bestellingen' : signInLink('/bestellingen')} className="to-orders">
            {t('Mijn bestellingen', 'Meine Bestellungen')}
            <ArrowRight size={16} />
          </Link>
        </div>
        <div className="tracking-postbox">
          <Image src="/art/postbox.svg" alt="" width={780} height={780} priority unoptimized />
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}
