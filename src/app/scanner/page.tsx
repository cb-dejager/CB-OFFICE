'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Crown } from 'lucide-react';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
import DocumentScanner from '@/components/scanner/DocumentScanner';

export default function ScannerPage() {
  const { t, stageTransfer, claimTransfer, user, premium } = useOffice();
  const [files, setFiles] = useState<File[]>();
  // ?next=sign: na het scannen meteen door naar de handtekening.
  const [next] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('next') === 'sign'
      ? 'sign'
      : '',
  );
  const router = useRouter();
  const takeFiles = useEffectEvent((key: string) => {
    const item = claimTransfer(key);
    if (item?.kind === 'files') setFiles(item.files);
  });
  useEffect(() => {
    const key = new URLSearchParams(location.search).get('pick');
    if (!key) return;
    const timer = window.setTimeout(() => takeFiles(key), 0);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="scanner-site">
      <BrandHeader active="/scanner" />
      <main className="scanner-page">
        <div className="scanner-intro">
          <h1>{t('Documentscanner', 'Dokumentenscanner')}</h1>
          <p>
            {t(
              'Maak van meerdere pagina’s één pdf of gebruik de tekst voor een antwoord.',
              'Erstelle aus mehreren Seiten eine PDF oder verwende den Text für eine Antwort.',
            )}
          </p>
        </div>
        {!premium && (
          <details className="scan-premium-hint">
            <summary>
              <Crown size={18} />
              <span className="scan-premium-title">
                {t('Gratis in je browser', 'Kostenlos im Browser')}
              </span>
              <span className="scan-premium-more">
                {t('Wat doet Premium?', 'Was macht Premium?')}
              </span>
              <ChevronDown size={16} className="scan-premium-caret" aria-hidden="true" />
            </summary>
            <div className="scan-premium-body">
              <p>
                {t(
                  'Scannen, draaien, combineren en de tekst herkennen: dat werkt hier gratis en volledig, in je eigen browser. Met Office Premium doen wij de tekstherkenning op onze server (sneller, beter Nederlands en Duits), bewaren we scans in je archief als je dat wilt, en hoort je persoonlijke inbox erbij.',
                  'Scannen, drehen, zusammenfügen und Text erkennen: das funktioniert hier kostenlos und vollständig in deinem Browser. Mit Office Premium erkennen wir den Text auf unserem Server (schneller, besser für Deutsch und Niederländisch), speichern Scans in deinem Archiv, wenn du willst, und dein persönliches Postfach ist inklusive.',
                )}
              </p>
              <Link className="cb-btn cb-btn-soft" href="/prijzen">
                {t('Bekijk Premium', 'Premium ansehen')}
              </Link>
            </div>
          </details>
        )}
        <p className="scanner-intro-link">
          {t('Een pdf ondertekenen in plaats van scannen?', 'Lieber eine PDF unterschreiben statt scannen?')}{' '}
          <Link href="/pdf-ondertekenen">{t('Zet je handtekening op de pdf', 'Setze deine Unterschrift auf die PDF')}</Link>
        </p>
        <DocumentScanner
          initialFiles={files}
          onSign={
            next === 'sign'
              ? (file) => {
                  const key = stageTransfer({ kind: 'files', files: [file] });
                  router.push(`/pdf-ondertekenen?pick=${key}`);
                }
              : undefined
          }
          onUse={(text) => {
            const key = stageTransfer({ kind: 'scan', text });
            router.push(`${user ? '/generator' : '/gratis'}?start=scan&pick=${key}`);
          }}
        />
      </main>
      <BrandFooter />
    </div>
  );
}
