'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CloudUpload } from 'lucide-react';
import { useOffice } from './OfficeProvider';
import { BrainiHello } from './Braini';
import CinematicGlobe from './CinematicGlobe';

/** The stage accepts document drops, but never captures clicks meant for the globe. */
export function GlobeStage() {
  const { t, stageTransfer } = useOffice();
  const router = useRouter();
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={`hero-visual ${drag ? 'hovering-file' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const files = Array.from(e.dataTransfer.files);
        if (!files.length) return;
        const key = stageTransfer({ kind: 'files', files });
        router.push(`/scanner?pick=${key}`);
      }}
    >
      <CinematicGlobe variant="landing" />
      <BrainiHello />
      {drag && (
        <div className="globe-drop">
          <CloudUpload size={32} />
          {t('Laat los om te scannen', 'Zum Scannen ablegen')}
        </div>
      )}
    </div>
  );
}
