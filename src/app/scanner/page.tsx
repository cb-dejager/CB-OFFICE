'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';
import DocumentScanner from '@/components/scanner/DocumentScanner';

export default function ScannerPage() {
  const { t, stageTransfer, claimTransfer, user } = useOffice();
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
            {t(
              'Maak van meerdere pagina’s één pdf of gebruik de tekst voor een antwoord.',
              'Erstelle aus mehreren Seiten eine PDF oder verwende den Text für eine Antwort.',
            )}
          </p>
        </div>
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
