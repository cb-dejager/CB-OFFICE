"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Camera,
  Contrast,
  Download,
  FileUp,
  RotateCw,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";

const MAX_PAGES = 10;

type ScannedPage = {
  id: string;
  dataUrl: string;
  rotation: 0 | 90 | 180 | 270;
  enhance: boolean;
  width: number;
  height: number;
};

async function renderPageCanvas(page: ScannedPage): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = page.dataUrl;
  await img.decode();

  const quarterTurns = page.rotation === 90 || page.rotation === 270;
  const targetW = quarterTurns ? img.naturalHeight : img.naturalWidth;
  const targetH = quarterTurns ? img.naturalWidth : img.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (page.enhance) {
    ctx.filter = "grayscale(1) contrast(1.45) brightness(1.06)";
  }
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((page.rotation * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read_failed"));
    reader.readAsDataURL(file);
  });
}

function measureImage(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("image_decode_failed"));
    img.src = dataUrl;
  });
}

export function DocumentScanner() {
  const { locale } = useI18n();
  const isDe = locale === "de";

  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canShare = useSyncExternalStore(
    () => () => {},
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  );

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  async function startCamera() {
    setCameraError(null);
    setNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isDe
          ? "Die Kamera wird in diesem Browser nicht unterstützt. Bitte Fotos direkt hochladen."
          : "De camera wordt in deze browser niet ondersteund. Upload foto's rechtstreeks.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(
        isDe
          ? "Kamerazugriff verweigert oder nicht verfügbar. Bitte erlaube die Kamera oder lade Fotos hoch."
          : "Cameratoegang geweigerd of niet beschikbaar. Sta de camera toe of upload foto's.",
      );
    }
  }

  async function captureFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    if (pages.length >= MAX_PAGES) {
      setNotice(isDe ? `Maximal ${MAX_PAGES} Seiten pro Scan.` : `Maximaal ${MAX_PAGES} pagina's per scan.`);
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    setPages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        dataUrl,
        rotation: 0,
        enhance: true,
        width: canvas.width,
        height: canvas.height,
      },
    ]);
    setNotice(isDe ? "Seite aufgenommen." : "Pagina vastgelegd.");
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setNotice(null);
    const remaining = MAX_PAGES - pages.length;
    if (remaining <= 0) {
      setNotice(isDe ? `Maximal ${MAX_PAGES} Seiten pro Scan.` : `Maximaal ${MAX_PAGES} pagina's per scan.`);
      return;
    }
    const chosen = Array.from(fileList)
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, remaining);

    const added: ScannedPage[] = [];
    for (const file of chosen) {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const size = await measureImage(dataUrl);
        added.push({
          id: crypto.randomUUID(),
          dataUrl,
          rotation: 0,
          enhance: false,
          width: size.width,
          height: size.height,
        });
      } catch {
        // Ignore unreadable image files individually.
      }
    }
    if (added.length > 0) {
      setPages((prev) => [...prev, ...added]);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function movePage(index: number, delta: -1 | 1) {
    setPages((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function buildPdfBlob(): Promise<Blob> {
    const { jsPDF } = await import("jspdf");
    const firstCanvas = await renderPageCanvas(pages[0]);
    const pdf = new jsPDF({
      orientation: firstCanvas.width > firstCanvas.height ? "landscape" : "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    for (let i = 0; i < pages.length; i++) {
      const canvas = i === 0 ? firstCanvas : await renderPageCanvas(pages[i]);
      const isLandscape = canvas.width > canvas.height;
      if (i > 0) pdf.addPage("a4", isLandscape ? "landscape" : "portrait");

      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const scale = Math.min(availW / canvas.width, availH / canvas.height);
      const drawW = canvas.width * scale;
      const drawH = canvas.height * scale;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;
      const imgData = canvas.toDataURL("image/jpeg", 0.86);
      pdf.addImage(imgData, "JPEG", x, y, drawW, drawH, undefined, "FAST");
    }

    return pdf.output("blob");
  }

  async function exportPdf() {
    if (pages.length === 0 || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const blob = await buildPdfBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `scan-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5_000);
      setNotice(
        isDe
          ? "PDF erstellt und heruntergeladen. Alles blieb lokal in deinem Browser."
          : "PDF aangemaakt en gedownload. Alles bleef lokaal in je browser.",
      );
    } catch {
      setNotice(isDe ? "PDF konnte nicht erstellt werden." : "De PDF kon niet worden aangemaakt.");
    } finally {
      setBusy(false);
    }
  }

  async function sharePdf() {
    if (pages.length === 0 || busy || !navigator.share) return;
    setBusy(true);
    setNotice(null);
    try {
      const blob = await buildPdfBlob();
      const file = new File([blob], `scan-${new Date().toISOString().slice(0, 10)}.pdf`, {
        type: "application/pdf",
      });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        await exportPdf();
        return;
      }
      await navigator.share({ files: [file], title: isDe ? "Dokumentenscan" : "Documentscan" });
    } catch {
      // User cancelled share sheet or device does not support file sharing.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="cb-card !rounded-[1.5rem] p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={cameraOpen ? stopCamera : startCamera}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-600 px-5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              {cameraOpen ? <X className="size-4" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
              {cameraOpen
                ? isDe ? "Kamera schließen" : "Camera sluiten"
                : isDe ? "Kamera öffnen" : "Camera openen"}
            </button>
            <button
              type="button"
              disabled={pages.length >= MAX_PAGES}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-45"
            >
              <FileUp className="size-4 text-brand-600" aria-hidden="true" />
              {isDe ? "Fotos wählen" : "Foto's kiezen"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) => void handleFiles(event.target.files)}
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-mint-deep">
            <ShieldCheck className="size-4" aria-hidden="true" />
            {isDe ? "Lokal im Browser · kein Upload" : "Lokaal in browser · geen upload"}
          </span>
        </div>

        {cameraError && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
            {cameraError}
          </p>
        )}

        {cameraOpen && (
          <div className="mt-4 overflow-hidden rounded-2xl bg-ink">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-[4/3] w-full object-cover"
            />
            <div className="flex items-center justify-center gap-3 p-4">
              <button
                type="button"
                onClick={() => void captureFrame()}
                disabled={pages.length >= MAX_PAGES}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-ink shadow-sm transition hover:bg-paper disabled:opacity-45"
              >
                <Camera className="size-4 text-brand-600" aria-hidden="true" />
                {isDe ? "Seite aufnehmen" : "Pagina scannen"} ({pages.length}/{MAX_PAGES})
              </button>
            </div>
          </div>
        )}
      </div>

      {notice && (
        <p role="status" className="rounded-xl bg-mint/40 px-4 py-3 text-sm font-medium text-mint-deep ring-1 ring-mint">
          {notice}
        </p>
      )}

      {pages.length === 0 ? (
        <div className="cb-card !rounded-[1.5rem] p-8 text-center">
          <p className="text-sm font-semibold text-ink">
            {isDe ? "Noch keine Seiten hinzugefügt" : "Nog geen pagina's toegevoegd"}
          </p>
          <p className="mt-1 text-xs text-mute">
            {isDe
              ? `Nimm bis zu ${MAX_PAGES} Seiten mit der Kamera auf oder wähle vorhandene Fotos aus.`
              : `Scan tot ${MAX_PAGES} pagina's met de camera of kies bestaande foto's.`}
          </p>
        </div>
      ) : (
        <>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((page, index) => (
              <li key={page.id} className="cb-card overflow-hidden !rounded-[1.25rem]">
                <div className="relative grid aspect-[3/4] place-items-center overflow-hidden bg-paper p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={page.dataUrl}
                    alt={isDe ? `Gescannte Seite ${index + 1}` : `Gescande pagina ${index + 1}`}
                    className="max-h-full max-w-full rounded object-contain transition"
                    style={{
                      transform: `rotate(${page.rotation}deg)`,
                      filter: page.enhance ? "grayscale(1) contrast(1.45) brightness(1.06)" : undefined,
                    }}
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-ink/80 px-2.5 py-0.5 text-xs font-bold text-white">
                    {index + 1} / {pages.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-line bg-white p-2.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPages((prev) =>
                          prev.map((item) =>
                            item.id === page.id
                              ? { ...item, rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270 }
                              : item,
                          ),
                        )
                      }
                      aria-label={isDe ? "Drehen" : "Draaien"}
                      className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:border-ink hover:text-ink"
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPages((prev) =>
                          prev.map((item) =>
                            item.id === page.id ? { ...item, enhance: !item.enhance } : item,
                          ),
                        )
                      }
                      aria-label={isDe ? "Dokument-Filter" : "Documentfilter"}
                      aria-pressed={page.enhance}
                      className={`grid size-8 place-items-center rounded-lg border transition ${
                        page.enhance
                          ? "border-brand-500 bg-brand-50 text-brand-700"
                          : "border-line text-ink-2 hover:border-ink hover:text-ink"
                      }`}
                    >
                      <Contrast className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => movePage(index, -1)}
                      aria-label={isDe ? "Nach oben" : "Omhoog"}
                      className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:border-ink hover:text-ink disabled:opacity-35"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === pages.length - 1}
                      onClick={() => movePage(index, 1)}
                      aria-label={isDe ? "Nach unten" : "Omlaag"}
                      className="grid size-8 place-items-center rounded-lg border border-line text-ink-2 hover:border-ink hover:text-ink disabled:opacity-35"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPages((prev) => prev.filter((item) => item.id !== page.id))}
                    aria-label={isDe ? "Entfernen" : "Verwijderen"}
                    className="grid size-8 place-items-center rounded-lg border border-line text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ol>

          <div className="cb-card flex flex-col gap-3 !rounded-[1.5rem] p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void exportPdf()}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"
              >
                <Download className="size-4" aria-hidden="true" />
                {busy
                  ? isDe ? "PDF wird erstellt…" : "PDF maken…"
                  : isDe ? "Als PDF herunterladen" : "Downloaden als PDF"}
              </button>
              {canShare && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sharePdf()}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-ink transition hover:border-ink disabled:opacity-50"
                >
                  <Share2 className="size-4 text-brand-600" aria-hidden="true" />
                  {isDe ? "Teilen" : "Delen"}
                </button>
              )}
            </div>
            <Link
              href="/brief-upload"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-graphite px-5 text-sm font-semibold text-white transition hover:bg-[#2b2a32]"
            >
              {isDe ? "Scan per Post senden" : "Scan per post versturen"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
