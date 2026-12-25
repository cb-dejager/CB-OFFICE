'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Expand, ScanLine, X } from 'lucide-react';
import type { CornerEditor, CornerPoints } from 'scanic';
import { blobCanvas, detectPage, type ScanPage } from '@/lib/scan-pages';
import { useOffice } from '../OfficeProvider';

function bounds(width: number, height: number): CornerPoints {
  return {
    topLeft: { x: 0, y: 0 },
    topRight: { x: width - 1, y: 0 },
    bottomRight: { x: width - 1, y: height - 1 },
    bottomLeft: { x: 0, y: height - 1 },
  };
}

export function Crop({
  page,
  cancel,
  accept,
}: {
  page: ScanPage;
  cancel: () => void;
  accept: (points: CornerPoints | null) => void;
}) {
  const { t } = useOffice();
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<CornerEditor | null>(null);
  const original = useRef<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const full = useRef(!page.crop);

  useEffect(() => {
    let dead = false;
    async function start() {
      const [{ createCornerEditor }, image] = await Promise.all([
        import('scanic'),
        blobCanvas(page.original),
      ]);
      if (dead || !host.current) return;
      original.current = image;
      editor.current = createCornerEditor({
        container: host.current,
        image,
        corners: page.crop ?? bounds(page.width, page.height),
        toolbar: { enabled: false },
        magnifier: { enabled: true, zoom: 2.2, size: 106 },
        theme: {
          accent: '#9372ff',
          edgeColor: '#8050ff',
          handleColor: '#fff',
          handleRingColor: '#8050ff',
          mask: 'rgba(7, 6, 24, .6)',
        },
        handleHitArea: 46,
        onChange: () => {
          full.current = false;
        },
        onConfirm: (points) => accept(full.current ? null : points),
        onCancel: cancel,
      });
      const labels = [
        t('Linksboven', 'Oben links'),
        t('Rechtsboven', 'Oben rechts'),
        t('Rechtsonder', 'Unten rechts'),
        t('Linksonder', 'Unten links'),
      ];
      host.current.querySelectorAll('.scanic-handle').forEach((handle, index) => {
        handle.setAttribute('aria-label', labels[index]);
      });
      full.current = !page.crop;
      setBusy(false);
    }
    void start().catch(() => {
      if (!dead) setFailed(true);
    });
    return () => {
      dead = true;
      editor.current?.destroy();
      editor.current = null;
      if (original.current) original.current.width = original.current.height = 1;
    };
    // A new page mounts a new editor. Parent updates must not reset a drag in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  async function auto() {
    if (!original.current) return;
    setBusy(true);
    const quad = await detectPage(original.current, page.width, page.height);
    if (!editor.current) return;
    if (quad) {
      editor.current.setCorners(quad);
      full.current = false;
    }
    setNotFound(!quad);
    setBusy(false);
  }
  return (
    <div className="crop-mode">
      <div className="crop-holder" ref={host} />
      <p role="status">
        {failed
          ? t('Bijsnijden is niet beschikbaar.', 'Zuschneiden ist nicht möglich.')
          : notFound
            ? t(
                'Geen rand gevonden. Sleep zelf de vier hoeken.',
                'Kein Rand gefunden. Verschiebe die vier Ecken.',
              )
            : t(
                'Sleep de vier hoeken naar de randen van de pagina.',
                'Ziehe die vier Ecken an den Seitenrand.',
              )}
      </p>
      <div className="crop-actions">
        <button type="button" className="cb-btn cb-btn-ghost" onClick={cancel}>
          <X size={16} />
          {t('Annuleren', 'Abbrechen')}
        </button>
        <button
          type="button"
          disabled={busy}
          className="cb-btn cb-btn-ghost"
          onClick={() => {
            editor.current?.setCorners(bounds(page.width, page.height));
            full.current = true;
            setNotFound(false);
          }}
        >
          <Expand size={16} />
          {t('Volledig', 'Ganzes Bild')}
        </button>
        <button type="button" disabled={busy} className="cb-btn cb-btn-ghost" onClick={auto}>
          <ScanLine size={16} />
          {t('Automatisch', 'Automatisch')}
        </button>
        <button
          type="button"
          disabled={busy}
          className="cb-btn cb-btn-violet"
          onClick={() => editor.current?.confirm()}
        >
          <Check size={16} />
          {t('Toepassen', 'Anwenden')}
        </button>
      </div>
    </div>
  );
}
