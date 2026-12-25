'use client';
import Link from 'next/link';
import { useOffice } from '@/components/OfficeProvider';
export default function MissingOrder() {
  const { t } = useOffice();
  return (
    <div className="cb-card p-7">
      <h1 className="font-display text-2xl">{t('Bestelling niet gevonden', 'Bestellung nicht gefunden')}</h1>
      <p className="my-3 text-sm text-mute">
        {t(
          'Controleer of je bent ingelogd met het juiste account.',
          'Prüfe, ob du mit dem richtigen Konto angemeldet bist.',
        )}
      </p>
      <Link className="mini-link" href="/bestellingen">
        {t('Mijn bestellingen', 'Meine Bestellungen')} →
      </Link>
    </div>
  );
}
