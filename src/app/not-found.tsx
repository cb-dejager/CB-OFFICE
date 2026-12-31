'use client';
import Link from 'next/link';
import { useOffice } from '@/components/OfficeProvider';

export default function NotFound() {
  const { t } = useOffice();
  return (
    <main className="status-page">
      <p className="status-code">404</p>
      <h1 className="font-display text-3xl">{t('Deze pagina bestaat niet', 'Diese Seite gibt es nicht')}</h1>
      <p className="status-text">
        {t(
          'Het adres is verouderd of verkeerd getypt. Ga terug naar de startpagina of open je brieven.',
          'Die Adresse ist veraltet oder falsch geschrieben. Geh zur Startseite oder öffne deine Briefe.',
        )}
      </p>
      <div className="status-actions">
        <Link className="cb-btn" href="/">{t('Naar de startpagina', 'Zur Startseite')}</Link>
        <Link className="mini-link" href="/brieven">{t('Mijn brieven', 'Meine Briefe')} →</Link>
      </div>
    </main>
  );
}
