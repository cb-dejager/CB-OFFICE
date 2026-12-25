'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { CornerPoints } from 'scanic';
import { Camera as CameraIcon, CameraOff, LoaderCircle, Scan, SwitchCamera, X } from 'lucide-react';
import { cornerKeys, detectPage } from '@/lib/scan-pages';
import { useOffice } from '../OfficeProvider';

type Props = {
  close: () => void;
  count: number;
  latest?: string;
  take: (video: HTMLVideoElement, corners: CornerPoints | null) => Promise<void>;
  fallback: () => void;
  upload: () => void;
};

function stable(last: CornerPoints, current: CornerPoints, size: number) {
  return cornerKeys.every(
    (k) => Math.hypot(last[k].x - current[k].x, last[k].y - current[k].y) < size * 0.012,
  );
}

export function Camera({ close, take, fallback, upload, count, latest }: Props) {
  const { t } = useOffice();
  const video = useRef<HTMLVideoElement>(null);
  const taken = useRef(false);
  const lastCapture = useRef<CornerPoints | null>(null);
  const afterCapture = useRef(0);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manual, setManual] = useState(false);
  const [front, setFront] = useState(false);
  const [error, setError] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [corners, setCorners] = useState<CornerPoints | null>(null);
  const [locked, setLocked] = useState(false);
  const ready = size.width > 0 && !error;

  function shoot(points: CornerPoints | null) {
    if (!video.current?.videoWidth || taken.current) return;
    taken.current = true;
    setSaving(true);
    lastCapture.current = points;
    void take(video.current, points).finally(() => {
      setSaving(false);
      afterCapture.current = performance.now() + 1250;
      setSaved(true);
      taken.current = false;
    });
  }
  const autoShot = useEffectEvent((points: CornerPoints) => {
    if (!manual) shoot(points);
  });

  useEffect(() => {
    const el = video.current!;
    let stream: MediaStream | undefined;
    let closed = false;
    const stop = () => {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
      el.srcObject = null;
    };
    function hidden() {
      if (document.hidden) {
        stop();
        setError(true);
      }
    }
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: front ? 'user' : 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
        });
        if (closed) {
          stop();
          return;
        }
        el.srcObject = stream;
        await el.play();
        if (closed) return;
        setSize({ width: el.videoWidth, height: el.videoHeight });
        stream.getVideoTracks()[0]?.addEventListener(
          'ended',
          () => {
            if (!closed) {
              stop();
              setError(true);
            }
          },
          { once: true },
        );
      } catch {
        if (!closed) {
          stop();
          setError(true);
        }
      }
    }
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    void start();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  }, [front]);

  useEffect(() => {
    if (!ready) return;
    const el = video.current!;
    let ended = false;
    let previous: CornerPoints | null = null;
    let fixed = 0;
    let lifted = 0;
    let tick = 0;
    async function frame() {
      const w = el.videoWidth,
        h = el.videoHeight;
      if (w && h && el.readyState >= 2 && !taken.current) {
        const result = await detectPage(el, w, h, true);
        if (ended) return;
        if (w !== size.width || h !== size.height) setSize({ width: w, height: h });
        setCorners(result);
        // Require the previous page to leave the frame or move significantly before auto-capture re-arms.
        // The manual shutter always works for aligned sheets stacked on top of one another.
        if (lastCapture.current) {
          lifted = !result || !stable(lastCapture.current, result, Math.min(w, h) * 9) ? lifted + 1 : 0;
          if (lifted >= 2) {
            lastCapture.current = null;
            lifted = 0;
          }
        }
        const waiting = !!lastCapture.current || performance.now() < afterCapture.current || taken.current;
        fixed = !waiting && result && previous && stable(previous, result, Math.min(w, h)) ? fixed + 1 : 0;
        previous = result;
        if (!waiting) setSaved(false);
        setLocked(fixed > 1);
        if (result && fixed >= 5 && !manual) {
          autoShot(result);
          fixed = 0;
        }
      }
      if (!ended) tick = window.setTimeout(frame, 230);
    }
    tick = window.setTimeout(frame, 250);
    return () => {
      ended = true;
      clearTimeout(tick);
    };
  }, [manual, ready, size.height, size.width]);

  return (
    <div className="camera-view">
      <div className="camera-controls">
        <button
          type="button"
          className="scan-icon"
          disabled={saving}
          aria-label={t('Camera sluiten', 'Kamera schließen')}
          onClick={close}
        >
          <X size={22} />
        </button>
        <button
          type="button"
          className="camera-mode"
          aria-pressed={!manual}
          disabled={!ready || saving}
          onClick={() => setManual(!manual)}
        >
          <Scan size={18} />
          {manual ? t('Handmatig', 'Manuell') : t('Automatisch', 'Automatisch')}
        </button>
        <button
          type="button"
          className="scan-icon"
          disabled={!ready || saving}
          aria-label={t('Camera wisselen', 'Kamera wechseln')}
          onClick={() => {
            setSize({ width: 0, height: 0 });
            setCorners(null);
            setFront(!front);
          }}
        >
          <SwitchCamera size={21} />
        </button>
      </div>
      <div className="camera-live">
        <video aria-label={t('Voorbeeld camera', 'Kameravorschau')} ref={video} muted playsInline autoPlay />
        {ready && (
          <svg
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            {corners ? (
              <polygon
                points={cornerKeys.map((k) => `${corners[k].x},${corners[k].y}`).join(' ')}
                fill={locked ? '#22d3aa25' : '#977cff35'}
                stroke={locked ? '#67ffda' : '#c6aeff'}
                vectorEffect="non-scaling-stroke"
                strokeWidth="3"
              />
            ) : (
              <rect
                x="12%"
                y="7%"
                width="76%"
                height="86%"
                rx="12"
                vectorEffect="non-scaling-stroke"
                stroke="#fff9"
                strokeWidth="1.5"
                strokeDasharray="8 7"
                fill="none"
              />
            )}
          </svg>
        )}
        {!error && !ready && (
          <div className="camera-info" role="status">
            <LoaderCircle className="animate-spin" size={28} />
            {t('Geef toestemming voor je camera.', 'Bitte erlaube den Kamerazugriff.')}
          </div>
        )}
        {error && (
          <div role="alert" className="camera-info">
            <CameraOff size={36} />
            <strong>{t('Geen camerabeeld', 'Kein Kamerabild')}</strong>
            <p>
              {t(
                'Controleer de cameratoegang in je browser of kies een foto of pdf van je apparaat.',
                'Prüfe den Kamerazugriff im Browser oder wähle ein Foto oder eine PDF vom Gerät.',
              )}
            </p>
            <button type="button" className="cb-btn cb-btn-violet" onClick={fallback}>
              <CameraIcon size={17} />
              {t('Camerafoto kiezen', 'Kamerafoto wählen')}
            </button>
            <button type="button" className="cb-btn cb-btn-ghost" onClick={upload}>
              {t('Bestanden kiezen', 'Dateien wählen')}
            </button>
          </div>
        )}
      </div>
      {!error && (
        <div className="camera-bottom">
          <p aria-live="polite">
            {saving
              ? t('Scan bewaren…', 'Scan übernehmen…')
              : saved
                ? t(
                    'Pagina gescand. Wissel van blad of tik op de sluiter.',
                    'Seite erfasst. Wechsle das Blatt oder tippe auf den Auslöser.',
                  )
                : manual
                  ? t('Tik op de sluiter om te scannen.', 'Tippe zum Scannen auf den Auslöser.')
                  : corners
                    ? t('Houd de camera stil…', 'Kamera ruhig halten…')
                    : t('Breng de hele pagina in beeld.', 'Bringe die ganze Seite ins Bild.')}
          </p>
          <div className="camera-collection">
            {latest && (
              <button
                className="camera-last"
                type="button"
                disabled={saving}
                onClick={close}
                aria-label={t('Bekijk scans', 'Scans ansehen')}
              >
                {/* Local thumbnail. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={latest} alt="" />
                <span>{count}</span>
              </button>
            )}
            <button
              type="button"
              aria-label={t('Foto maken', 'Foto aufnehmen')}
              disabled={!ready || saving}
              onClick={() => shoot(corners)}
              className="scan-shutter"
            />
            {count > 0 && (
              <button className="camera-finish" type="button" disabled={saving} onClick={close}>
                {t('Klaar', 'Fertig')} ({count})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
