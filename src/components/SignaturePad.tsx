'use client';

import { useRef, useState, useEffect, type PointerEvent } from 'react';
import { Check, Eraser, LoaderCircle, PenLine, RotateCcw, Signature, Trash2, Type } from 'lucide-react';
import { localDay } from '@/lib/office';
import { useOffice } from './OfficeProvider';
import { Modal } from './UI';
import { InkMark } from './InkMark';
import {
  Ink,
  type InkName,
  decodeMark,
  encodeMark,
  fitMark,
  penCommands,
  sampleMark,
  type Mark,
  type Point,
} from '@/lib/signature';
import { lettering } from '@/lib/lettering';
import './signature.css';

export function MarkPreview({ value }: { value: string }) {
  const mark = decodeMark(value);
  if (!mark) return null;
  return (
    <svg viewBox="0 0 600 180" aria-hidden="true" className="signed-mark">
      <InkMark mark={mark} />
    </svg>
  );
}

type Props = {
  value: string;
  name: string;
  demo: boolean;
  /** Waar de handtekening heen gaat; de kleine lettertjes verschillen. */
  purpose?: 'letter' | 'pdf';
  apply: (value: string) => void;
  close: () => void;
};

export function SignaturePad({ value, name, demo, purpose = 'letter', apply, close }: Props) {
  const { t } = useOffice();
  const [method, setMethod] = useState<'pen' | 'type'>('pen');
  const [ink, setInk] = useState<InkName>('blue');
  const [paths, setPaths] = useState<Point[][]>([]);
  const [typed, setTyped] = useState(name.length <= 40 ? name : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<{ pointer: number; line: Point[] } | null>(null);
  const count = useRef(0);
  const pad = useRef<SVGSVGElement>(null);
  function scaledDrawing() {
    const bounds = pad.current?.getBoundingClientRect();
    const factor = bounds?.width ? ((bounds.height / bounds.width) * 600) / 180 : 1;
    // Preserve the drawn aspect ratio on paper even when the phone uses a taller writing surface.
    return fitMark(penCommands(paths.map((path) => path.map(([x, y]): Point => [x, y * factor]))));
  }
  useEffect(() => {
    const node = pad.current;
    if (!node) return;
    // The browser may suppress the next tap when it interprets a rapid stroke as a fling.
    // Cancel that default only on the drawing surface, not on the modal or its controls.
    const preventFling = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    node.addEventListener('touchstart', preventFling, { passive: false });
    return () => node.removeEventListener('touchstart', preventFling);
  }, [method, demo]);
  const title = t('Handtekening', 'Unterschrift');
  function place(e: PointerEvent<SVGSVGElement>): Point {
    const box = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(Math.min(597, Math.max(3, ((e.clientX - box.left) * 600) / box.width))),
      Math.round(Math.min(177, Math.max(3, ((e.clientY - box.top) * 180) / box.height))),
    ];
  }
  function begin(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || active.current || paths.length >= 80) return;
    setError('');
    const line = [place(e)];
    e.currentTarget.setPointerCapture(e.pointerId);
    active.current = { pointer: e.pointerId, line };
    count.current++;
    setPaths((old) => [...old, line]);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const record = active.current;
    if (!record || record.pointer !== e.pointerId) return;
    if (count.current > 3600) {
      setError(
        t('Te veel lijnen. Wis een streek en probeer opnieuw.', 'Zu viele Linien. Entferne einen Strich.'),
      );
      return;
    }
    const point = place(e);
    const last = record.line[record.line.length - 1];
    if (Math.hypot(last[0] - point[0], last[1] - point[1]) < 1.5) return;
    count.current++;
    record.line = [...record.line, point];
    const line = record.line;
    setPaths((old) => [...old.slice(0, -1), line]);
  }
  function end(e: PointerEvent<SVGSVGElement>) {
    if (active.current?.pointer !== e.pointerId) return;
    if (e.type === 'pointerup') move(e);
    active.current = null;
  }
  function reset(all: boolean) {
    active.current = null;
    const next = all ? [] : paths.slice(0, -1);
    count.current = next.reduce((n, stroke) => n + stroke.length, 0);
    setPaths(next);
    setError('');
  }
  async function submit() {
    if (demo) {
      apply(sampleMark);
      return;
    }
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const commands = method === 'type' ? await lettering(typed) : scaledDrawing();
      apply(encodeMark({ ink, kind: method, commands, date: localDay() }));
    } catch {
      setError(
        method === 'type'
          ? t(
              'Gebruik een kortere naam met Latijnse letters of teken je handtekening.',
              'Verwende einen kürzeren Namen mit lateinischen Buchstaben oder zeichne deine Unterschrift.',
            )
          : t(
              'Teken een duidelijkere handtekening met wat meer hoogte en breedte.',
              'Zeichne die Unterschrift etwas größer.',
            ),
      );
    } finally {
      setBusy(false);
    }
  }
  const current: Mark = { kind: 'pen', ink, commands: penCommands(paths) };
  return (
    <Modal title={title} onClose={close}>
      {demo ? (
        <>
          <div className="sign-sample">
            <MarkPreview value={sampleMark} />
          </div>
          <p className="notice mt-4">
            {t(
              'In de gedeelde demo gebruik je een voorbeeld. Teken je eigen handtekening in de gratis tool of in je persoonlijke account.',
              'Im gemeinsamen Demokonto verwenden wir ein Muster. Im Gratis-Tool oder eigenen Konto kannst du selbst unterschreiben.',
            )}
          </p>
        </>
      ) : (
        <>
          <div className="sign-tabs" role="group" aria-label={title}>
            <button
              type="button"
              aria-pressed={method === 'pen'}
              onClick={() => {
                setMethod('pen');
                setError('');
              }}
            >
              <PenLine size={16} />
              {t('Tekenen', 'Zeichnen')}
            </button>
            <button
              type="button"
              aria-pressed={method === 'type'}
              onClick={() => {
                setMethod('type');
                setError('');
              }}
            >
              <Type size={16} />
              {t('Typen', 'Tippen')}
            </button>
          </div>
          {method === 'pen' ? (
            <div className="sign-surface">
              {!paths.length && (
                <span>
                  <Signature size={30} strokeWidth={1.4} />
                  {t('Teken hier met je muis, pen of vinger', 'Hier mit Stift, Maus oder Finger zeichnen')}
                </span>
              )}
              <svg
                viewBox="0 0 600 180"
                ref={pad}
                preserveAspectRatio="none"
                className="sign-pad"
                role="img"
                aria-label={t('Tekenveld', 'Zeichenfeld')}
                onPointerDown={begin}
                onPointerMove={move}
                onPointerUp={end}
                onLostPointerCapture={end}
                onPointerCancel={end}
              >
                <InkMark mark={current} />
              </svg>
            </div>
          ) : (
            <>
              <div className="sign-surface sign-typeset" style={{ color: Ink[ink] }}>
                <span
                  style={{ fontSize: `clamp(20px,${Math.min(18, 158 / Math.max(1, typed.length))}cqw,78px)` }}
                >
                  {typed || t('Je naam', 'Dein Name')}
                </span>
              </div>
              <input
                aria-label={t('Naam voor de handtekening', 'Name für die Unterschrift')}
                placeholder={t('Typ je naam', 'Namen eingeben')}
                value={typed}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setError('');
                }}
                maxLength={40}
                autoComplete="name"
              />
            </>
          )}
          <div className="sign-actions">
            <div className="ink-options" role="group" aria-label={t('Inktkleur', 'Tintenfarbe')}>
              {(['blue', 'black'] as const).map((color) => (
                <button
                  type="button"
                  key={color}
                  aria-label={color === 'blue' ? t('Blauwe inkt', 'Blau') : t('Zwarte inkt', 'Schwarz')}
                  aria-pressed={ink === color}
                  style={{ color: Ink[color] }}
                  onClick={() => setInk(color)}
                >
                  <i>{ink === color && <Check size={14} />}</i>
                </button>
              ))}
            </div>
            {method === 'pen' && (
              <>
                <button
                  disabled={!paths.length}
                  onClick={() => reset(false)}
                  aria-label={t('Laatste streek ongedaan maken', 'Letzten Strich entfernen')}
                  className="icon-ctrl"
                >
                  <RotateCcw size={15} />
                </button>
                <button disabled={!paths.length} onClick={() => reset(true)} className="mini-link">
                  <Eraser size={15} />
                  {t('Wissen', 'Leeren')}
                </button>
              </>
            )}
          </div>
          <p className="sign-disclosure">
            {purpose === 'pdf'
              ? t(
                  'Je handtekening wordt als laag in jouw pdf gezet; het origineel blijft intact. Dit is een visuele handtekening, geen gekwalificeerde elektronische handtekening.',
                  'Deine Unterschrift wird als Ebene in deine PDF gesetzt; das Original bleibt erhalten. Dies ist eine sichtbare, keine qualifizierte elektronische Signatur.',
                )
              : t(
                  'Alleen voor deze brief. Bij wijzigingen in tekst of adres onderteken je opnieuw. Dit is een visuele handtekening, geen gekwalificeerde elektronische handtekening.',
                  'Nur für diesen Brief. Nach Text- oder Adressänderungen bitte erneut unterschreiben. Dies ist eine sichtbare, keine qualifizierte elektronische Signatur.',
                )}
          </p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions sign-buttons">
        {value ? (
          <button className="cb-btn cb-btn-ghost" type="button" onClick={() => apply('')}>
            <Trash2 size={15} />
            {t('Verwijderen', 'Entfernen')}
          </button>
        ) : (
          <button type="button" className="cb-btn cb-btn-ghost" onClick={close}>
            {t('Annuleren', 'Abbrechen')}
          </button>
        )}
        <button
          className="cb-btn cb-btn-violet"
          type="button"
          onClick={submit}
          disabled={busy || (!demo && (method === 'pen' ? !paths.length : !typed.trim()))}
        >
          {busy ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={16} />}
          {demo ? t('Voorbeeld plaatsen', 'Muster einsetzen') : t('Plaatsen', 'Einfügen')}
        </button>
      </div>
    </Modal>
  );
}
