'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useOffice } from '../OfficeProvider';
import DocumentScanner from './DocumentScanner';

export default function ScanDialog({
  initialFiles,
  close,
  onUse,
}: {
  initialFiles: File[];
  close: () => void;
  onUse: (text: string) => void;
}) {
  const { t } = useOffice();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return createPortal(
    <dialog
      className="scan-dialog"
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="scan-dialog-head">
        <h2 id={id}>{t('Documentscanner', 'Dokumentenscanner')}</h2>
        <button
          type="button"
          aria-label={t('Scanner sluiten', 'Scanner schließen')}
          className="icon-ctrl"
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      <DocumentScanner initialFiles={initialFiles} onUse={onUse} embedded />
    </dialog>,
    document.body,
  );
}
