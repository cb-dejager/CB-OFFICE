'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useOffice } from '@/components/OfficeProvider';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useOffice();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="status-page">
      <p className="status-code">!</p>
      <h1 className="font-display text-3xl">{t('Er ging iets mis', 'Etwas ist schiefgelaufen')}</h1>
      <p className="status-text">
        {t(
          'Je gegevens zijn niet verloren. Probeer het opnieuw; lukt het niet, kom later terug.',
          'Deine Daten sind nicht verloren. Versuche es erneut; klappt es nicht, komm später zurück.',
        )}
        {error.digest ? <span className="status-digest"> · {error.digest}</span> : null}
      </p>
      <div className="status-actions">
        <button type="button" className="cb-btn" onClick={() => reset()}>
          {t('Opnieuw proberen', 'Erneut versuchen')}
        </button>
        <Link className="mini-link" href="/">{t('Naar de startpagina', 'Zur Startseite')} →</Link>
      </div>
    </main>
  );
}
