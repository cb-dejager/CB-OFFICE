'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Crown } from 'lucide-react';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
import DocumentScanner from '@/components/scanner/DocumentScanner';

export default function ScannerPage() {
  const { t, stageTransfer, claimTransfer, user, premium } = useOffice();
  const [files, setFiles] = useState<File[]>();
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
            {premium
              ? t(
                  'Maak van meerdere pagina’s één pdf of gebruik de tekst voor een antwoord.',
                  'Erstelle aus mehreren Seiten eine PDF oder verwende den Text für eine Antwort.',
                )
              : t(
                  'Scan een pagina naar pdf of laat de tekst herkennen — gratis, in je eigen browser.',
                  'Scanne eine Seite als PDF oder lasse den Text erkennen — kostenlos, in deinem Browser.',
                )}
          </p>
        </div>
        {!premium && (
          <div className="scan-premium-hint" role="note">
            <Crown size={18} />
            <p>
              {t(
                'Demo: één pagina, en de tekst wordt in je browser herkend. Met Office Premium scan je tot tien pagina’s, herkennen wij de tekst op onze eigen server en bewaar je scans in je persoonlijke archief.',
                'Demo: eine Seite, Text wird im Browser erkannt. Mit Office Premium scannst du bis zu zehn Seiten, erkennen wir den Text auf unserem eigenen Server und speicherst Scans in deinem persönlichen Archiv.',
              )}
            </p>
            <Link className="cb-btn cb-btn-soft" href="/prijzen">
              {t('Bekijk Premium', 'Premium ansehen')}
            </Link>
          </div>
        )}
        <DocumentScanner
          initialFiles={files}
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
