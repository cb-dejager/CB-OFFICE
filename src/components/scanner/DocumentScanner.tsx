'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera as CameraIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Crop as CropIcon,
  Download,
  FilePlus2,
  Files,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  PenLine,
  RotateCw,
  ScanText,
  Share,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useOffice } from '../OfficeProvider';
import { Camera } from './Camera';
import { Crop } from './Crop';
import {
  editScan,
  importPages,
  PAGE_LIMIT,
  photograph,
  SCAN_TYPES,
  type PageEdits,
  type ScanPage,
} from '@/lib/scan-pages';
import type { Recognition } from '@/lib/scan-output';
import './scanner.css';

type Input = {
  initialFiles?: File[];
  onUse: (text: string) => void;
  embedded?: boolean;
  /** Geef de scan door aan de onderteken-tool in plaats van hem te downloaden. */
  onSign?: (file: File) => void;
};
type Operation = 'files' | 'edit' | 'recognize' | 'pdf';

function Preview({ page, position }: { page: ScanPage; position: number }) {
  const image = useRef<HTMLImageElement>(null);
  const { t } = useOffice();
  useEffect(() => {
    const url = URL.createObjectURL(page.image);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [page.image]);
  // Browser-private blob; not a public file and never sent to the image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} alt={`${t('Pagina', 'Seite')} ${position}`} className="scan-preview-image" />;
}

function ScanArt() {
  return (
    <div className="scanner-art" aria-hidden="true">
      <div className="scanner-paper">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <span />
      <span />
      <span />
      <span />
      <b />
    </div>
  );
}

export default function DocumentScanner({ initialFiles, onUse, embedded = false, onSign }: Input) {
  const { t, premium } = useOffice();
  // Tien pagina's, draaien, bijsnijden, combineren: dat gebeurt allemaal in de
  // browser en kost ons niets, dus dat is voor iedereen. Wat wél geld kost —
  // server-OCR, het archief — hoort bij Premium; daar is `premium` voor.
  const pageLimit = PAGE_LIMIT;
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [selected, select] = useState(0);
  const [previous, setPrevious] = useState<{ pages: ScanPage[]; index: number } | null>(null);
  const [view, setView] = useState<'pages' | 'camera' | 'crop' | 'text'>('pages');
  const [task, setTask] = useState<Operation | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState({ page: 1, percent: 0 });
  const [result, setResult] = useState<Recognition | null>(null);
  const [archive, setArchive] = useState<'temporary' | 'keeping' | 'kept' | 'removed' | 'error'>(
    'temporary',
  );
  const [readyPdf, setReadyPdf] = useState<File | null>(null);
  const [error, fail] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const cameraUpload = useRef<HTMLInputElement>(null);
  const activeTask = useRef<AbortController | null>(null);
  const pageStrip = useRef<HTMLDivElement>(null);
  const current = pages[selected];
  const count = pages.length;
  const isFull = count >= pageLimit;
  const busy = !!task;
  // De privacybelofte verschilt per laag: in de demo verlaat niets het apparaat,
  // met Premium gaat alleen de pagina naar onze eigen server voor de herkenning.
  const privateNote = premium
    ? t(
        'Je scans blijven op dit apparaat. Alleen voor tekstherkenning staan pagina’s tijdelijk op onze server; daarna gaan ze weg.',
        'Deine Scans bleiben auf diesem Gerät. Nur zur Texterkennung liegen Seiten kurz auf unserem Server; danach werden sie gelöscht.',
      )
    : t(
        'Deze demo werkt volledig in je browser: je pagina’s worden niet naar ons verstuurd.',
        'Diese Demo arbeitet vollständig in deinem Browser: Deine Seiten werden nicht an uns gesendet.',
      );
  const statuses = {
    files: t('Pagina’s voorbereiden…', 'Seiten vorbereiten…'),
    edit: t('Pagina aanpassen…', 'Seite bearbeiten…'),
    pdf: t('Pdf maken…', 'PDF erstellen…'),
    recognize: `${t('Tekst herkennen', 'Texterkennung')} · ${progress.page}/${count} · ${progress.percent}%`,
  };

  function message(err: unknown, action: Operation) {
    if (err instanceof Error) {
      if (err.message === 'page_count')
        return t(
          `Maximaal ${pageLimit} pagina’s per scan. Kies minder bestanden of verwijder eerst een pagina.`,
          `Maximal ${pageLimit} Seiten pro Scan. Wähle weniger Dateien oder entferne zuerst eine Seite.`,
        );
      if (err.message === 'file_size')
        return t('Kies bestanden van maximaal 12 MB per stuk.', 'Wähle Dateien bis zu je 12 MB.');
      if (err.message === 'file_type')
        return t(
          'Kies een foto (jpg, png, webp of heic) of een pdf.',
          'Wähle ein Foto (JPG, PNG, WebP oder HEIC) oder eine PDF.',
        );
      if (err.name === 'PasswordException')
        return t(
          'Deze pdf is beveiligd. Kies een pdf zonder wachtwoord.',
          'Diese PDF ist geschützt. Wähle eine PDF ohne Passwort.',
        );
    }
    if (action === 'recognize')
      return t(
        'Tekstherkenning is niet gelukt. Probeer het opnieuw of download je scan als pdf.',
        'Die Texterkennung ist fehlgeschlagen. Versuche es erneut oder lade den Scan als PDF herunter.',
      );
    if (action === 'edit')
      return t(
        'De bewerking is niet gelukt. Je origineel is bewaard.',
        'Bearbeiten fehlgeschlagen. Das Original ist noch vorhanden.',
      );
    if (action === 'pdf')
      return t(
        'De pdf kon niet worden gemaakt. Probeer minder pagina’s.',
        'Die PDF konnte nicht erstellt werden. Versuche es mit weniger Seiten.',
      );
    return t(
      'Het bestand is niet leesbaar. Kies een andere foto of pdf.',
      'Die Datei ist nicht lesbar. Wähle ein anderes Foto oder eine andere PDF.',
    );
  }

  function cancelTask() {
    activeTask.current?.abort();
    activeTask.current = null;
    setTask(null);
  }
  useEffect(
    () => () => {
      activeTask.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const tab = pageStrip.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (tab && pageStrip.current) {
      const strip = pageStrip.current;
      strip.scrollLeft +=
        tab.getBoundingClientRect().left -
        strip.getBoundingClientRect().left -
        (strip.clientWidth - tab.offsetWidth) / 2;
    }
  }, [selected, view, count]);

  async function run<T>(
    action: Operation,
    job: (signal: AbortSignal) => Promise<T>,
    commit: (value: T) => void,
  ) {
    if (activeTask.current && !activeTask.current.signal.aborted) return;
    const controller = new AbortController();
    activeTask.current = controller;
    fail('');
    setTask(action);
    try {
      const value = await job(controller.signal);
      if (!controller.signal.aborted) commit(value);
    } catch (err) {
      if (!controller.signal.aborted) fail(message(err, action));
    } finally {
      if (activeTask.current === controller) {
        activeTask.current = null;
        setTask(null);
      }
    }
  }
  function update(next: ScanPage[], index: number, reversible = true) {
    setPrevious(reversible ? { pages, index: selected } : null);
    setPages(next);
    select(index);
    fail('');
    setResult(null);
    setReadyPdf(null);
  }
  function addFiles(files: File[]) {
    if (!files.length || busy) return;
    setView('pages');
    let trimmed = 0;
    void run(
      'files',
      (signal) => importPages(files, pageLimit - count, signal, (skipped) => (trimmed = skipped)),
      (batch) => {
        update([...pages, ...batch], count, false);
        // `update` ruimt de melding op; deze uitleg komt er dus na.
        if (trimmed)
          fail(
            t(
              `Maximaal ${PAGE_LIMIT} pagina’s per scan. ${trimmed} ${trimmed === 1 ? 'pagina is' : 'pagina’s zijn'} uit dit bestand niet toegevoegd.`,
              `Maximal ${PAGE_LIMIT} Seiten pro Scan. ${trimmed} ${trimmed === 1 ? 'Seite wurde' : 'Seiten wurden'} aus dieser Datei nicht hinzugefügt.`,
            ),
          );
      },
    );
  }
  const receive = useEffectEvent(addFiles);
  useEffect(() => {
    if (!initialFiles?.length) return;
    const timer = window.setTimeout(() => receive(initialFiles), 0);
    return () => window.clearTimeout(timer);
  }, [initialFiles]);
  function edit(patch: Partial<PageEdits>) {
    setView('pages');
    void run(
      'edit',
      () => editScan(current, patch),
      (updated) =>
        update(
          pages.map((p) => (p.id === updated.id ? updated : p)),
          selected,
        ),
    );
  }
  function move(direction: number) {
    const next = [...pages];
    const target = selected + direction;
    if (!next[target]) return;
    [next[target], next[selected]] = [current, next[target]];
    update(next, target);
  }
  function recognize() {
    if (result) {
      setView('text');
      return;
    }
    setProgress({ page: 1, percent: 0 });
    setArchive('temporary');
    void run(
      'recognize',
      async (signal) => {
        // Paperless-OCR op de ICT-server als primair spoor; tesseract lokaal als fallback.
        const { recognizePagesSmart } = await import('@/lib/scan-recognize');
        return recognizePagesSmart(
          pages,
          (page, percent) => {
            if (!signal.aborted) setProgress({ page, percent });
          },
          signal,
          { server: premium },
        );
      },
      (text) => {
        setResult(text);
        setView('text');
      },
    );
  }
  /**
   * De tekst is klaar: de pagina's staan alleen nog tijdelijk op de server. Bewaren
   * is een expliciete keuze (#81) — zonder klik verdwijnen ze.
   */
  async function decideArchive(keep: boolean) {
    const taskId = result?.archive?.taskId;
    if (!taskId || archive === 'keeping') return;
    setArchive('keeping');
    try {
      const res = await fetch(
        `/api/scan/recognize?taskId=${encodeURIComponent(taskId)}`,
        keep
          ? {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ keep: true }),
            }
          : { method: 'DELETE' },
      );
      setArchive(res.ok ? (keep ? 'kept' : 'removed') : 'error');
      if (!res.ok)
        fail(
          t(
            'Dat lukte niet. Probeer het opnieuw; zonder keuze wordt de scan automatisch verwijderd.',
            'Das hat nicht geklappt. Versuche es erneut; ohne Auswahl wird der Scan automatisch gelöscht.',
          ),
        );
    } catch {
      setArchive('error');
      fail(
        t(
          'Geen verbinding. De scan wordt automatisch verwijderd.',
          'Keine Verbindung. Der Scan wird automatisch gelöscht.',
        ),
      );
    }
  }

  function sendFile(file: File) {
    if (!navigator.canShare?.({ files: [file] })) {
      fail(
        t(
          'Delen lukt niet op dit apparaat. Kies Pdf downloaden.',
          'Teilen nicht möglich. Wähle PDF herunterladen.',
        ),
      );
      return;
    }
    void navigator.share({ files: [file] }).catch((error) => {
      if (error?.name !== 'AbortError')
        fail(
          t(
            'Delen is niet gelukt. Download de pdf om hem zelf te bewaren.',
            'Teilen fehlgeschlagen. Du kannst die PDF herunterladen.',
          ),
        );
    });
  }
  function exportPages(share: boolean) {
    fail('');
    if (share && readyPdf) {
      sendFile(readyPdf);
      return;
    }
    void run(
      'pdf',
      async (signal) => readyPdf ?? (await import('@/lib/scan-output')).buildScanPdf(pages, signal),
      (file) => {
        if (share) {
          // Preparing a large file can consume transient activation, particularly in Safari.
          // Offer a direct user-gesture action rather than invoking share on a stale gesture.
          setReadyPdf(file);
          if (navigator.userActivation?.isActive) sendFile(file);
        } else {
          const url = URL.createObjectURL(file);
          const link = document.createElement('a');
          link.href = url;
          link.download = file.name;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
      },
    );
  }
  // Scannen en dan ondertekenen: dezelfde pdf die "Pdf downloaden" maakt gaat
  // mee naar /pdf-ondertekenen, zonder tussenstap op schijf.
  function signScan() {
    fail('');
    void run(
      'pdf',
      async (signal) => readyPdf ?? (await import('@/lib/scan-output')).buildScanPdf(pages, signal),
      (file) => {
        setReadyPdf(file);
        onSign?.(file);
      },
    );
  }
  const undo = previous && !busy && (
    <button type="button" className="scan-undo" onClick={() => update(previous.pages, previous.index, false)}>
      <Undo2 size={15} />
      {t('Ongedaan maken', 'Rückgängig')}
    </button>
  );

  return (
    <div className="scanner" aria-busy={busy}>
      <input
        type="file"
        multiple
        accept={SCAN_TYPES}
        ref={upload}
        style={{ display: 'none' }}
        aria-label={t('Foto’s of pdf’s selecteren', 'Fotos oder PDFs wählen')}
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <input
        type="file"
        accept="image/*"
        capture="environment"
        ref={cameraUpload}
        style={{ display: 'none' }}
        aria-label={t('Foto met telefoon maken', 'Handyfoto aufnehmen')}
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {view === 'camera' ? (
        <Camera
          count={count}
          latest={pages[count - 1]?.thumbnail}
          close={() => setView('pages')}
          take={async (video, corners) => {
            let saved = false;
            await run(
              'files',
              () => photograph(video, corners),
              (photo) => {
                update([...pages, photo], count, false);
                saved = true;
              },
            );
            if (!saved || count + 1 >= pageLimit) setView('pages');
          }}
          fallback={() => cameraUpload.current?.click()}
          upload={() => upload.current?.click()}
        />
      ) : view === 'crop' && current ? (
        <Crop page={current} cancel={() => setView('pages')} accept={(crop) => edit({ crop })} />
      ) : view === 'text' && result ? (
        <div className="scan-reading">
          <button className="scan-link" type="button" onClick={() => setView('pages')}>
            <ArrowLeft size={16} />
            {t('Terug naar pagina’s', 'Zurück zu den Seiten')}
          </button>
          <h2>{t('Controleer de tekst', 'Text überprüfen')}</h2>
          <p>
            {t(
              'Verbeter eventuele leesfouten voordat je de tekst gebruikt. Alleen deze tekst gaat mee naar de Briefstudio.',
              'Korrigiere mögliche Lesefehler. Nur dieser Text wird ins Briefstudio übernommen.',
            )}
          </p>
          {!!result.missing.length && (
            <p role="alert" className="scan-warning">
              {t('Geen tekst herkend op pagina', 'Kein Text erkannt auf Seite')} {result.missing.join(', ')}.{' '}
              {t('Voeg ontbrekende tekst toe of scan opnieuw.', 'Ergänze fehlenden Text oder scanne erneut.')}
            </p>
          )}
          {result.archive && archive !== 'removed' && (
            <div className="scan-archive" role="group" aria-label={t('Archiefkeuze', 'Archivauswahl')}>
              {archive === 'kept' ? (
                <p className="scan-archive-hint">
                  <Check size={16} />{' '}
                  {t(
                    'Bewaard in je persoonlijke archief.',
                    'In deinem persönlichen Archiv gespeichert.',
                  )}
                </p>
              ) : (
                <>
                  <p className="scan-archive-hint">
                    <LockKeyhole size={16} />{' '}
                    {t(
                      'Deze pagina’s staan tijdelijk op onze server voor de tekstherkenning. Ze gaan automatisch weg, tenzij je ze bewaart.',
                      'Diese Seiten liegen zur Texterkennung kurz auf unserem Server. Sie werden automatisch gelöscht, wenn du sie nicht speicherst.',
                    )}
                  </p>
                  <div className="scan-archive-actions">
                    <button
                      type="button"
                      className="cb-btn cb-btn-violet"
                      disabled={archive === 'keeping'}
                      onClick={() => void decideArchive(true)}
                    >
                      {t('Bewaar in archief', 'Im Archiv speichern')}
                    </button>
                    <button
                      type="button"
                      className="scan-link"
                      disabled={archive === 'keeping'}
                      onClick={() => void decideArchive(false)}
                    >
                      <Trash2 size={15} /> {t('Verwijder nu', 'Jetzt löschen')}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <textarea
            rows={11}
            aria-label={t('Herkende tekst', 'Erkannter Text')}
            value={result.text}
            onChange={(e) => setResult({ ...result, text: e.target.value })}
          />
          <div className="scan-actions-end">
            <small>
              {result.text.length} / 30000 {t('tekens', 'Zeichen')}
            </small>
            <button
              type="button"
              className="cb-btn cb-btn-violet"
              disabled={!result.text.trim() || result.text.length > 30000}
              onClick={() => {
                // Meenemen van de tekst is geen bewaaropdracht: de tijdelijke pagina's gaan weg.
                if (result.archive && archive !== 'kept') void decideArchive(false);
                onUse(result.text.trim());
              }}
            >
              {embedded
                ? t('Tekst gebruiken', 'Text übernehmen')
                : t('Naar de Briefstudio', 'Zum Briefstudio')}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`scan-grid ${drag ? 'is-dragging' : ''} ${current ? 'has-pages' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDrag(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            addFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <div className="scan-main">
            {!current ? (
              <button
                type="button"
                disabled={busy}
                className="scan-empty"
                onClick={() => upload.current?.click()}
              >
                <ScanArt />
                <strong>
                  {drag
                    ? t('Laat hier los', 'Hier ablegen')
                    : t('Sleep je bestanden hierheen', 'Ziehe deine Dateien hierher')}
                </strong>
                <span>{t('of tik om bestanden te kiezen', 'oder tippe, um Dateien auszuwählen')}</span>
              </button>
            ) : (
              <>
                <div className="scan-sheet">
                  <Preview page={current} position={selected + 1} />
                  <span className="scan-counter" aria-live="polite">
                    {selected + 1} / {count}
                  </span>
                </div>
                <div className="scan-strip" ref={pageStrip}>
                  {pages.map((p, index) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={selected === index}
                      aria-label={`${t('Pagina', 'Seite')} ${index + 1}`}
                      onClick={() => select(index)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.thumbnail} alt="" />
                      <b>{index + 1}</b>
                    </button>
                  ))}
                  {!isFull && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={t('Bestand toevoegen', 'Datei hinzufügen')}
                      onClick={() => upload.current?.click()}
                    >
                      <FilePlus2 size={21} />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="scan-sidebar">
            {current ? (
              <>
                <div className="scan-page-title">
                  <h2>
                    {t('Pagina', 'Seite')} {selected + 1}
                  </h2>
                  <div>
                    <button
                      className="scan-icon"
                      type="button"
                      disabled={busy || !selected}
                      onClick={() => move(-1)}
                      aria-label={t('Pagina naar voren', 'Seite nach vorne')}
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      className="scan-icon"
                      type="button"
                      disabled={busy || selected === count - 1}
                      onClick={() => move(1)}
                      aria-label={t('Pagina naar achteren', 'Seite nach hinten')}
                    >
                      <ChevronRight size={20} />
                    </button>
                  </div>
                </div>
                <div className="scan-tools">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => edit({ turns: (current.turns + 1) % 4 })}
                  >
                    <RotateCw size={20} />
                    {t('Draaien', 'Drehen')}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setView('crop')}>
                    <CropIcon size={20} />
                    {t('Bijsnijden', 'Zuschneiden')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      update(
                        pages.filter((p) => p.id !== current.id),
                        Math.max(0, Math.min(count - 2, selected)),
                      )
                    }
                  >
                    <Trash2 size={20} />
                    {t('Verwijderen', 'Löschen')}
                  </button>
                </div>
                <div className="scan-tones" role="group" aria-label={t('Kleurfilter', 'Farbfilter')}>
                  {(['color', 'gray', 'mono'] as const).map((tone, i) => (
                    <button
                      type="button"
                      key={tone}
                      disabled={busy}
                      aria-pressed={current.filter === tone}
                      onClick={() => {
                        if (tone !== current.filter) edit({ filter: tone });
                      }}
                    >
                      {current.filter === tone && <Check size={13} />}
                      {[t('Kleur', 'Farbe'), t('Grijs', 'Grau'), t('Zwart-wit', 'S/W')][i]}
                    </button>
                  ))}
                </div>
                {undo}
              </>
            ) : (
              <>
                <div className="scan-label">
                  <Files size={16} />
                  {t('Tot 10 pagina’s', 'Bis zu 10 Seiten')}
                </div>
                <h2>{t('Nieuwe scan', 'Neuer Scan')}</h2>
                <p>
                  {t(
                    'Gebruik je camera of combineer foto’s en pdf’s. Je kunt de randen en volgorde achteraf aanpassen.',
                    'Nutze deine Kamera oder kombiniere Fotos und PDFs. Ränder und Reihenfolge kannst du nachträglich anpassen.',
                  )}
                </p>
                {undo}
              </>
            )}
            {!isFull ? (
              <div className="scan-buttons">
                <button
                  type="button"
                  className={`cb-btn ${current ? 'cb-btn-soft' : 'cb-btn-violet'}`}
                  disabled={busy}
                  onClick={() => {
                    fail('');
                    setView('camera');
                  }}
                >
                  <CameraIcon size={18} />
                  {current ? t('Volgende scan', 'Nächster Scan') : t('Camera starten', 'Kamera starten')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="cb-btn cb-btn-ghost"
                  onClick={() => upload.current?.click()}
                >
                  <ImagePlus size={18} />
                  {current
                    ? t('Toevoegen', 'Hinzufügen')
                    : t('Foto’s of pdf kiezen', 'Fotos oder PDF wählen')}
                </button>
              </div>
            ) : (
              <p>
                {t(
                  'Je hebt het maximum van 10 pagina’s bereikt.',
                  'Du hast die maximale Anzahl von 10 Seiten erreicht.',
                )}
              </p>
            )}
            {current ? (
              <div className="scan-output">
                <div className="scan-export">
                  <button
                    type="button"
                    className="cb-btn cb-btn-violet"
                    disabled={busy}
                    onClick={() => exportPages(false)}
                  >
                    <Download size={17} />
                    {t('Pdf downloaden', 'PDF herunterladen')} ({count})
                  </button>
                  {typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && (
                    <button
                      type="button"
                      className="cb-btn cb-btn-soft"
                      aria-label={t('Pdf delen', 'PDF teilen')}
                      title={t('Pdf delen', 'PDF teilen')}
                      disabled={busy}
                      onClick={() => exportPages(true)}
                    >
                      <Share size={19} />
                    </button>
                  )}
                </div>
                {readyPdf && (
                  <button
                    className="scan-link justify-center"
                    type="button"
                    onClick={() => sendFile(readyPdf)}
                  >
                    <Share size={15} />
                    {t('Open deelmenu', 'Teilen-Menü öffnen')}
                  </button>
                )}
                <button type="button" className="cb-btn cb-btn-ghost" disabled={busy} onClick={recognize}>
                  <ScanText size={18} />
                  {result ? t('Tekst controleren', 'Text überprüfen') : t('Tekst herkennen', 'Text erkennen')}
                </button>
                {onSign && (
                  <button type="button" className="cb-btn cb-btn-ghost" disabled={busy} onClick={signScan}>
                    <PenLine size={18} />
                    {t('Onderteken deze pdf', 'Diese PDF unterschreiben')}
                  </button>
                )}
              </div>
            ) : (
              <small>JPG, PNG, HEIC, WebP, PDF · {t('12 MB per bestand', '12 MB pro Datei')}</small>
            )}
            {error && (
              <div className="scan-warning" role="alert">
                {error}
              </div>
            )}
            <div className="scan-local">
              <LockKeyhole size={15} />
              {privateNote}
            </div>
          </div>
          {task && (
            <div className="scan-busy" role="status">
              <LoaderCircle size={32} className="animate-spin" />
              {statuses[task]}
              {task === 'recognize' && <progress max={100} value={progress.percent} />}
              <button type="button" className="cb-btn cb-btn-ghost" onClick={cancelTask}>
                <X size={16} />
                {t('Annuleren', 'Abbrechen')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
