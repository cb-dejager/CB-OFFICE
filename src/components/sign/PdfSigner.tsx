'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Crown,
  Download,
  Eraser,
  FileUp,
  LoaderCircle,
  Minus,
  PenLine,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useOffice } from '@/components/OfficeProvider';
import { SignaturePad } from '@/components/SignaturePad';
import { Ink, decodeMark, svgPath, type Mark } from '@/lib/signature';
import { FREE_SIGNATURES, FREE_STORAGE_KEY, signaturesLeft, watermarkText, type Quota } from '@/lib/sign';
import './sign.css';
import { download, openPdf, renderPage, signedName, signedPdf, type OpenedPdf } from '@/lib/sign-pdf';

type Placement = { id: string; page: number; x: number; y: number; width: number };

// Eigen event: de `storage`-gebeurtenis vuurt niet in hetzelfde tabblad.
const FREE_EVENT = 'office-signatures';

function readFree() {
  try {
    return Number(window.localStorage.getItem(FREE_STORAGE_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function subscribeFree(onChange: () => void) {
  window.addEventListener(FREE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(FREE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
type CreditPack = { amount: number; currency: string; count: number };
type Status = { quota: Quota; pack: CreditPack | null; checkoutReady?: boolean };

const MAX_BYTES = 25 * 1024 * 1024;

function money(pack: CreditPack, de: boolean) {
  return new Intl.NumberFormat(de ? 'de-DE' : 'nl-NL', {
    style: 'currency',
    currency: pack.currency || 'EUR',
  }).format(pack.amount / 100);
}

/**
 * De onderteken-tool. Alles gebeurt in de browser: de pdf wordt hier gelezen,
 * de handtekening wordt hier gerasterd en het resultaat gaat met pdf-lib terug
 * het originele bestand in. De server kent alleen de teller.
 */
export function PdfSigner() {
  const { t, de, user, premium, claimTransfer } = useOffice();
  const query = useSearchParams();
  const stage = useRef<HTMLDivElement>(null);
  // De pagina wordt met de hand in deze laag gezet. Dat mag niet in de laag die
  // React zelf beheert (de handtekeningen wonen daar ook): dan vechten React en
  // pdf.js om dezelfde kinderen en klapt de pagina eruit.
  const pageLayer = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status | null>(null);
  // De anonieme teller leeft in de browser. `useSyncExternalStore` leest hem
  // zonder hydrated-mismatch: op de server is het aantal nul, in de browser het
  // echte aantal.
  const anonUsed = useSyncExternalStore(subscribeFree, readFree, () => 0);
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [opened, setOpened] = useState<OpenedPdf | null>(null);
  const [page, setPage] = useState(0);
  const [marks, setMarks] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [mark, setMark] = useState('');
  const [padOpen, setPadOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(false);
  const [done, setDone] = useState(false);

  const quota = status?.quota ?? null;
  const freeLeft = user ? (quota?.freeLeft ?? FREE_SIGNATURES) : signaturesLeft(anonUsed);
  const unlimited = premium || !!quota?.premium;
  const credits = quota?.credits ?? 0;
  const canSign = unlimited || freeLeft > 0 || credits > 0;
  const decoded: Mark | null = mark ? decodeMark(mark) : null;

  useEffect(() => {
    let alive = true;
    fetch('/api/sign/status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: Status) => {
        if (alive) setStatus(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user?.id]);

  // Na een geslaagde aankoop meteen het nieuwe saldo laten zien.
  useEffect(() => {
    if (query.get('tegoed') !== 'actief') return;
    fetch('/api/sign/status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: Status) => {
        setStatus(data);
        setLimit(false);
        setDone(true);
      })
      .catch(() => {});
  }, [query]);

  const takeFile = useCallback(
    async (incoming: File | null | undefined) => {
      if (!incoming) return;
      setError('');
      setDone(false);
      if (!/\.pdf$/i.test(incoming.name) && incoming.type !== 'application/pdf') {
        setError(t('Kies een pdf-bestand.', 'Wähle eine PDF-Datei.'));
        return;
      }
      if (incoming.size > MAX_BYTES) {
        setError(t('Deze pdf is groter dan 25 MB.', 'Diese PDF ist größer als 25 MB.'));
        return;
      }
      setBusy('open');
      try {
        const data = new Uint8Array(await incoming.arrayBuffer());
        const next = await openPdf(data);
        setFile(incoming);
        setBytes(data);
        setOpened(next);
        setPage(0);
        setMarks([]);
        setSelected(null);
      } catch {
        setError(
          t(
            'Deze pdf kan niet geopend worden. Is hij beveiligd met een wachtwoord?',
            'Diese PDF lässt sich nicht öffnen. Ist sie passwortgeschützt?',
          ),
        );
      } finally {
        setBusy('');
      }
    },
    [t],
  );

  // Kwam je net uit de scanner ("Onderteken deze pdf")? Dan ligt de scan al
  // klaar onder een eenmalige sleutel in de URL. De overname gebeurt in een
  // microtaak: `takeFile` zet meteen state, en dat hoort niet in de body van
  // een effect. De sleutel is eenmalig, dus een tweede ronde doet niets.
  const pick = query.get('pick');
  const claimRef = useRef(claimTransfer);
  const takeRef = useRef(takeFile);
  useEffect(() => {
    claimRef.current = claimTransfer;
    takeRef.current = takeFile;
  });
  useEffect(() => {
    if (!pick) return;
    const item = claimRef.current(pick);
    const pdf =
      item?.kind === 'files'
        ? item.files.find((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
        : null;
    if (pdf) void Promise.resolve().then(() => takeRef.current(pdf));
  }, [pick]);

  // De pagina tekenen; bij een andere pagina of een ander venster opnieuw.
  useEffect(() => {
    const node = pageLayer.current;
    if (!node || !opened) return;
    let cancelled = false;
    setBusy('render');
    renderPage(opened.doc, page + 1, node.clientWidth || 640)
      .then(({ canvas }) => {
        if (cancelled) return;
        canvas.className = 'sign-page-canvas';
        canvas.style.width = '100%';
        canvas.style.height = 'auto';
        node.replaceChildren(canvas);
        setBusy('');
      })
      .catch(() => {
        if (!cancelled) setBusy('');
      });
    return () => {
      cancelled = true;
      node.replaceChildren();
    };
  }, [opened, page]);

  function place(event: React.MouseEvent<HTMLDivElement>) {
    if (!opened) return;
    const target = event.target as HTMLElement;
    if (!stage.current?.contains(target)) return;
    // De pagina zelf is een canvas onder de cursor; een handtekening of knop
    // erop is geen klik "op de pagina".
    if (target.closest('.sign-mark, button, input')) return;
    if (!mark) {
      setPadOpen(true);
      return;
    }
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const width = 0.24;
    const x = Math.min(1 - width, Math.max(0, (event.clientX - box.left) / box.width - width / 2));
    const y = Math.min(0.94, Math.max(0.02, (event.clientY - box.top) / box.height - 0.05));
    const id = crypto.randomUUID();
    setMarks((old) => [...old, { id, page, x, y, width }]);
    setSelected(id);
  }

  function drag(event: React.PointerEvent<HTMLDivElement>, placement: Placement) {
    event.stopPropagation();
    setSelected(placement.id);
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = placement.x;
    const originY = placement.y;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      const x = Math.min(1 - placement.width, Math.max(0, originX + (moveEvent.clientX - startX) / box.width));
      const y = Math.min(0.97, Math.max(0, originY + (moveEvent.clientY - startY) / box.height));
      setMarks((old) => old.map((item) => (item.id === placement.id ? { ...item, x, y } : item)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function resize(delta: number) {
    if (!selected) return;
    setMarks((old) =>
      old.map((item) =>
        item.id === selected
          ? { ...item, width: Math.min(1 - item.x, Math.max(0.06, item.width + delta)) }
          : item,
      ),
    );
  }

  function removeSelected() {
    setMarks((old) => old.filter((item) => item.id !== selected));
    setSelected(null);
  }

  async function save() {
    if (!opened || !bytes || !file || !decoded) {
      setError(t('Zet eerst een handtekening op de pagina.', 'Setze zuerst eine Unterschrift auf die Seite.'));
      return;
    }
    if (marks.length === 0) {
      setError(t('Zet eerst een handtekening op de pagina.', 'Setze zuerst eine Unterschrift auf die Seite.'));
      return;
    }
    if (!canSign) {
      setLimit(true);
      return;
    }
    setBusy('save');
    setError('');
    try {
      const transforms: number[][] = [];
      for (let n = 1; n <= opened.doc.numPages; n++) {
        transforms.push((await opened.doc.getPage(n)).getViewport({ scale: 1 }).transform);
      }
      // Eerst het bestand maken, dan pas afboeken: wie tegen de grens aanloopt
      // heeft dan geen credit verbruikt aan een pdf die hij niet krijgt.
      const built = await signedPdf(bytes, {
        marks: marks.map(({ page: p, x, y, width }) => ({ page: p, x, y, width })),
        mark: decoded,
        watermark: unlimited || (user && credits > 0) ? null : watermarkText(de),
        pages: opened.pages,
        transforms,
        title: signedName(file.name, de),
      });

      if (user) {
        const res = await fetch('/api/sign/consume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pages: opened.doc.numPages }),
        });
        if (res.status === 402) {
          setLimit(true);
          setBusy('');
          return;
        }
        const data = (await res.json().catch(() => null)) as { quota?: Quota } | null;
        if (data?.quota) setStatus((old) => ({ quota: data.quota as Quota, pack: old?.pack ?? null }));
      } else {
        const used = Number(window.localStorage.getItem(FREE_STORAGE_KEY) || 0) + 1;
        window.localStorage.setItem(FREE_STORAGE_KEY, String(used));
        window.dispatchEvent(new Event(FREE_EVENT));
      }
      download(built, signedName(file.name, de));
      setDone(true);
    } catch (err) {
      console.error('[sign] export failed', err);
      setError(
        t(
          'Ondertekenen lukte niet met dit bestand. Probeer een andere pdf.',
          'Das Unterzeichnen hat mit dieser Datei nicht geklappt. Versuche eine andere PDF.',
        ),
      );
    } finally {
      setBusy('');
    }
  }

  const view = opened?.pages[page];
  const selectedMark = marks.find((item) => item.id === selected) ?? null;

  return (
    <div className="grid gap-6">
      <div className="cb-card flex flex-wrap items-center justify-between gap-4 p-5">
        <p className="text-sm text-mute">
          {unlimited
            ? t('Premium: onbeperkt ondertekenen, zonder voetregel.', 'Premium: unbegrenzt unterzeichnen, ohne Fußzeile.')
            : user
              ? t(
                  `${freeLeft} van ${FREE_SIGNATURES} gratis over · tegoed: ${credits}`,
                  `${freeLeft} von ${FREE_SIGNATURES} gratis übrig · Guthaben: ${credits}`,
                )
              : t(
                  `${freeLeft} van ${FREE_SIGNATURES} gratis — zonder account`,
                  `${freeLeft} von ${FREE_SIGNATURES} gratis — ohne Konto`,
                )}
        </p>
        {!unlimited && (
          <div className="flex flex-wrap items-center gap-3">
            <Link className="mini-link" href="/prijzen">
              <Crown size={15} />
              {t('Office Premium', 'Office Premium')}
            </Link>
            {status?.pack && status.checkoutReady && user && (
              <button
                type="button"
                className="cb-btn cb-btn-violet"
                disabled={busy === 'buy'}
                onClick={async () => {
                  setBusy('buy');
                  const res = await fetch('/api/sign/checkout', { method: 'POST' });
                  const data = (await res.json().catch(() => ({}))) as { url?: string };
                  if (data.url) window.location.assign(data.url);
                  else setBusy('');
                }}
              >
                {busy === 'buy' ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
                {t(
                  `${status.pack.count} handtekeningen voor ${money(status.pack, de)}`,
                  `${status.pack.count} Unterschriften für ${money(status.pack, de)}`,
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {!opened ? (
        <>
          <label
            className="cb-card flex cursor-pointer flex-col items-center justify-center gap-3 px-6 py-14 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void takeFile(event.dataTransfer.files[0]);
            }}
          >
            <FileUp size={34} className="text-[#6d40db]" aria-hidden />
            <b className="font-display text-xl">
              {busy === 'open'
                ? t('Pdf openen…', 'PDF wird geöffnet…')
                : t('Sleep je pdf hierheen', 'Zieh deine PDF hierher')}
            </b>
            <span className="text-sm text-mute">
              {t('of klik om een bestand te kiezen · max 25 MB', 'oder klicke, um eine Datei zu wählen · max. 25 MB')}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(event) => void takeFile(event.target.files?.[0])}
            />
          </label>
          <div className="cb-card mt-3 flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-mute">
              {t(
                'Nog op papier? Scan het document eerst — de pdf komt meteen hier terug om te ondertekenen.',
                'Noch auf Papier? Scanne das Dokument zuerst — die PDF landet direkt hier zum Unterschreiben.',
              )}
            </p>
            <Link className="cb-btn cb-btn-soft" href="/scanner?next=sign">
              <Camera size={17} />
              {t('Scannen en ondertekenen', 'Scannen und unterschreiben')}
            </Link>
          </div>
        </>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
          <div className="cb-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="cb-btn cb-btn-ghost"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  aria-label={t('Vorige pagina', 'Vorige Seite')}
                >
                  <ArrowLeft size={15} />
                </button>
                <span className="text-sm text-mute">
                  {t('Pagina', 'Seite')} {page + 1} / {opened.doc.numPages}
                </span>
                <button
                  type="button"
                  className="cb-btn cb-btn-ghost"
                  disabled={page + 1 >= opened.doc.numPages}
                  onClick={() => setPage((p) => Math.min(opened.doc.numPages - 1, p + 1))}
                  aria-label={t('Volgende pagina', 'Nächste Seite')}
                >
                  <ArrowRight size={15} />
                </button>
              </div>
              <span className="truncate text-xs text-mute">{file?.name}</span>
            </div>

            <div
              ref={stage}
              role="application"
              aria-label={t('Pdf-pagina', 'PDF-Seite')}
              className="sign-stage"
              style={view ? { aspectRatio: `${view.width} / ${view.height}` } : undefined}
              onClick={place}
            >
              <div ref={pageLayer} className="sign-page-layer" />
              {marks
                .filter((item) => item.page === page)
                .map((item) => (
                  <div
                    key={item.id}
                    className={`sign-mark ${selected === item.id ? 'is-selected' : ''}`}
                    style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, width: `${item.width * 100}%` }}
                    onPointerDown={(event) => drag(event, item)}
                  >
                    {decoded && <MarkSvg mark={decoded} />}
                  </div>
                ))}
              {busy === 'render' && (
                <div className="sign-stage-busy">
                  <LoaderCircle size={20} className="animate-spin" />
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-mute">
              {t(
                'Klik op de pagina om je handtekening te zetten; sleep hem naar de juiste plek.',
                'Klicke auf die Seite, um zu unterschreiben; ziehe die Unterschrift an die richtige Stelle.',
              )}
            </p>
          </div>

          <div className="grid gap-3">
            <button type="button" className="cb-btn cb-btn-violet" onClick={() => setPadOpen(true)}>
              <PenLine size={16} />
              {decoded ? t('Handtekening wijzigen', 'Unterschrift ändern') : t('Handtekening tekenen', 'Unterschrift zeichnen')}
            </button>
            <div className="cb-card grid gap-2 p-4">
              <b className="text-sm">{t('Geselecteerde handtekening', 'Ausgewählte Unterschrift')}</b>
              {selectedMark ? (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="cb-btn cb-btn-ghost" onClick={() => resize(-0.04)} aria-label={t('Kleiner', 'Kleiner')}>
                    <Minus size={15} />
                  </button>
                  <button type="button" className="cb-btn cb-btn-ghost" onClick={() => resize(0.04)} aria-label={t('Groter', 'Größer')}>
                    <Plus size={15} />
                  </button>
                  <button type="button" className="cb-btn cb-btn-ghost" onClick={removeSelected}>
                    <Trash2 size={15} />
                    {t('Weg', 'Weg')}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-mute">
                  {marks.length
                    ? t('Klik op een handtekening om hem aan te passen.', 'Klicke auf eine Unterschrift, um sie anzupassen.')
                    : t('Nog niets gezet.', 'Noch nichts gesetzt.')}
                </p>
              )}
              <button
                type="button"
                className="mini-link mt-1"
                onClick={() => {
                  setMarks([]);
                  setSelected(null);
                }}
                disabled={!marks.length}
              >
                <Eraser size={14} />
                {t('Alles wissen', 'Alles löschen')}
              </button>
            </div>
            <button
              type="button"
              className="cb-btn cb-btn-ink"
              disabled={busy === 'save' || !marks.length}
              onClick={() => void save()}
            >
              {busy === 'save' ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
              {t('Ondertekenen en downloaden', 'Unterschreiben und herunterladen')}
            </button>
            {!unlimited && (
              <p className="text-xs text-mute">
                {t(
                  'Gratis exemplaren hebben een kleine voetregel onderaan. Met tegoed of Premium is de pdf helemaal schoon.',
                  'Kostenlose Exemplare haben eine kleine Fußzeile. Mit Guthaben oder Premium ist die PDF vollständig sauber.',
                )}
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-[#fff0f4] p-3 text-sm text-[#913142]">
          <TriangleAlert size={16} />
          {error}
        </p>
      )}

      {done && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-[#eefaf3] p-3 text-sm text-[#1f6b4a]">
          <Check size={16} />
          {t('Gelukt — je pdf is gedownload.', 'Fertig — deine PDF wurde heruntergeladen.')}
        </p>
      )}

      {limit && (
        <div className="cb-card grid gap-3 border-[#e4dcfa] bg-[#f7f3ff] p-5">
          <b className="font-display text-lg">
            {t('Je gratis handtekeningen zijn gebruikt', 'Deine kostenlosen Unterschriften sind aufgebraucht')}
          </b>
          <p className="text-sm text-mute">
            {t(
              `Je hebt ${FREE_SIGNATURES} handtekeningen gratis gebruikt. Koop een tegoed of neem Office Premium: dan is ondertekenen onbeperkt en zonder voetregel.`,
              `Du hast ${FREE_SIGNATURES} Unterschriften kostenlos genutzt. Kaufe ein Guthaben oder nimm Office Premium: dann ist Unterzeichnen unbegrenzt und ohne Fußzeile.`,
            )}
          </p>
          <div className="flex flex-wrap gap-3">
            {status?.pack && status.checkoutReady && user ? (
              <button
                type="button"
                className="cb-btn cb-btn-violet"
                disabled={busy === 'buy'}
                onClick={async () => {
                  setBusy('buy');
                  const res = await fetch('/api/sign/checkout', { method: 'POST' });
                  const data = (await res.json().catch(() => ({}))) as { url?: string };
                  if (data.url) window.location.assign(data.url);
                  else setBusy('');
                }}
              >
                <Plus size={15} />
                {t(
                  `${status.pack.count} handtekeningen voor ${money(status.pack, de)}`,
                  `${status.pack.count} Unterschriften für ${money(status.pack, de)}`,
                )}
              </button>
            ) : null}
            <Link className="cb-btn cb-btn-soft" href="/prijzen">
              <Crown size={15} />
              {t('Bekijk Office Premium', 'Office Premium ansehen')}
            </Link>
            {!user && (
              <Link className="mini-link" href="/login?next=/pdf-ondertekenen">
                {t('Inloggen voor nog drie gratis', 'Anmelden für drei weitere gratis')}
              </Link>
            )}
          </div>
        </div>
      )}

      {padOpen && (
        <SignaturePad
          value={mark}
          name=""
          demo={false}
          purpose="pdf"
          apply={(value) => {
            setMark(value);
            setPadOpen(false);
          }}
          close={() => setPadOpen(false)}
        />
      )}
    </div>
  );
}

/** Dezelfde paden als de Briefstudio, maar hier als losse svg in de pagina. */
function MarkSvg({ mark }: { mark: Mark }) {
  return (
    <svg viewBox="0 0 600 180" aria-hidden="true" className="sign-mark-svg">
      <path
        d={svgPath(mark.commands)}
        fill="none"
        stroke={Ink[mark.ink]}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
