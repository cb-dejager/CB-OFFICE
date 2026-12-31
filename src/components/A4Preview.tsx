'use client';

import { useEffect, useState, useRef } from 'react';
import { useOffice } from './OfficeProvider';
import { ChevronLeft, ChevronRight, FileText, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { previewPages, type Paper } from '@/lib/printing';
import type { Mailing } from '@/lib/office';
import { InkMark } from './InkMark';
import './paper.css';

export function A4Preview({
  senderName,
  senderAddress,
  senderCountry,
  recipientName,
  recipientAddress,
  recipientCountry,
  subject,
  body,
  date,
  locale,
  signature,
  barcode,
}: Partial<Mailing>) {
  const { t, de } = useOffice();
  const [papers, setPapers] = useState<Paper[]>([]);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const page = Math.min(index, Math.max(papers.length - 1, 0));
  const lang = locale || (de ? 'de' : 'nl');
  const german = lang === 'de';
  const empty = !body && !subject;
  const placed = papers[page]?.signature;
  const viewedMark = useRef(signature);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      previewPages({
        senderName: senderName || null,
        senderAddress: senderAddress || null,
        senderCountry: senderCountry || null,
        recipientName: recipientName || null,
        recipientAddress: recipientAddress || null,
        recipientCountry: recipientCountry || null,
        subject: subject || null,
        body: body || '',
        signature,
        date,
        locale: lang,
        barcode: barcode || null,
      })
        .then((p) => {
          if (!active) return;
          setPapers(p);
          setFailed(false);
          if (signature && signature !== viewedMark.current) setIndex(p.length - 1);
          else setIndex((i) => Math.min(i, p.length - 1));
          viewedMark.current = signature;
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    }, 75);
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [
    senderName,
    senderAddress,
    senderCountry,
    recipientName,
    recipientAddress,
    recipientCountry,
    subject,
    body,
    signature,
    date,
    lang,
    barcode,
  ]);
  function turn(n: number) {
    setIndex(n);
    viewport.current?.scrollTo(0, 0);
  }
  return (
    <div className="paper-viewer">
      <div className="paper-tools">
        <span className="paper-format">
          <FileText size={15} />
          A4<span> · DIN 5008</span>
        </span>
        <div className="paper-count">
          {papers.length > 1 && (
            <button
              type="button"
              aria-label={t('Vorige pagina', 'Vorherige Seite')}
              disabled={!page}
              onClick={() => turn(page - 1)}
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <span aria-live="polite">
            {page + 1} / {papers.length || 1}
          </span>
          {papers.length > 1 && (
            <button
              type="button"
              aria-label={t('Volgende pagina', 'Nächste Seite')}
              disabled={page >= papers.length - 1}
              onClick={() => turn(page + 1)}
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        <div className="paper-zoom">
          <button
            type="button"
            onClick={() => setZoom(zoom - 0.5)}
            aria-label={t('Uitzoomen', 'Verkleinern')}
            disabled={zoom <= 1}
          >
            <ZoomOut size={15} />
          </button>
          {zoom > 1 && (
            <button type="button" onClick={() => setZoom(1)} aria-label={t('Passend maken', 'Anpassen')}>
              <Maximize2 size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom(zoom + 0.5)}
            aria-label={t('Inzoomen', 'Vergrößern')}
            disabled={zoom >= 3}
          >
            <ZoomIn size={15} />
          </button>
        </div>
      </div>
      {failed && <p role="alert">{t('Voorbeeld niet beschikbaar.', 'Vorschau nicht verfügbar.')}</p>}
      <div ref={viewport} className="paper-scroll" data-zoomed={zoom > 1}>
        <svg
          viewBox="0 0 210 297"
          className="a4-sheet"
          style={{ width: `${zoom * 100}%` }}
          role="img"
          aria-label={t('Afdrukvoorbeeld', 'Druckvorschau')}
        >
          <path d="M4 105h4 M4 210h4" stroke="#999" strokeWidth=".12" />
          <g fill="#9795ac" fontSize="4">
            {!page && !senderName && (
              <text x="25" y="22" fontSize="5" fontWeight="bold">
                {german ? 'Absender' : 'Afzender'}
              </text>
            )}
            {!page && !recipientName && !recipientAddress && (
              <>
                <text x="22" y="56">
                  {german ? 'Empfänger' : 'Ontvanger'}
                </text>
                <rect x="22" y="60" width="39" height="2" fill="#eae9f1" />
                <rect x="22" y="65" width="31" height="2" fill="#eae9f1" />
              </>
            )}
            {empty && (
              <>
                <text x="25" y="105" fontWeight="bold">
                  {german ? 'Betreff' : 'Onderwerp'}
                </text>
                <text x="25" y="119">
                  {german ? 'Dein Brief erscheint hier.' : 'Je brief verschijnt hier.'}
                </text>
                {[1, 2, 3, 4, 5].map((i) => (
                  <rect key={i} x="25" y={120 + 6 * i} width={i === 5 ? 79 : 160} height="2" fill="#efeff4" />
                ))}
              </>
            )}
          </g>
          {papers[page]?.lines.map((line, i) => (
            <text
              key={i}
              x={line.x}
              y={line.y}
              fontSize={(line.size * 25.4) / 72}
              fontWeight={line.bold ? 700 : 400}
              fill={line.muted ? '#606060' : '#1c1c1c'}
              style={{ whiteSpace: 'pre' }}
            >
              {line.text}
            </text>
          ))}
          {papers[page]?.qr && (
            <g>
              <rect
                x={papers[page].qr!.x}
                y={papers[page].qr!.y}
                width={papers[page].qr!.size}
                height={papers[page].qr!.size}
                fill="none"
                stroke="#1c1c1c"
                strokeWidth="0.2"
              />
              <text
                x={papers[page].qr!.x + papers[page].qr!.size / 2}
                y={papers[page].qr!.y + papers[page].qr!.size / 2}
                fontSize="3.2"
                fill="#606060"
                textAnchor="middle"
              >
                QR
              </text>
            </g>
          )}
          {placed && (
            <g className="a4-mark" transform={`translate(${placed.x} ${placed.y}) scale(${placed.scale})`}>
              <InkMark mark={placed.mark} />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
