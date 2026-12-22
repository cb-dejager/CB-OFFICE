"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/provider";

type PdfJsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type PdfDocument = import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentProxy;

/** Render one original PDF page at a time, locally in the browser; no retypesetting. */
export function OriginalPreview({ file, onPageRendered, variant = "original" }: { file: File; onPageRendered: (page: number, total: number) => void; variant?: "original" | "addressSheet" | "packet" }) {
  const { locale } = useI18n();
  const de = locale === "de";
  const canvas = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PdfDocument | null>(null);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let loading: ReturnType<PdfJsModule["getDocument"]> | undefined;
    (async () => {
      try {
        // The legacy build includes required ECMAScript polyfills for browsers
        // that do not yet implement Map.prototype.getOrInsertComputed.
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = "/api/pdf-worker";
        const bytes = await file.arrayBuffer();
        if (cancelled) return;
        loading = pdfjs.getDocument({ data: new Uint8Array(bytes), stopAtErrors: true, useSystemFonts: false, standardFontDataUrl: new URL("/api/pdf-standard-fonts/", window.location.href).href });
        const pdf = await loading.promise;
        if (cancelled) return;
        if (!pdf.numPages || pdf.numPages > (variant === "packet" ? 21 : 20)) throw new Error("Invalid page count");
        setDocument(pdf);
      } catch {
        if (!cancelled) { setFailed(true); setRendering(false); }
      }
    })();
    return () => { cancelled = true; void loading?.destroy(); };
  }, [file, variant]);

  useEffect(() => {
    if (!document || !canvas.current) return;
    let cancelled = false;
    let task: import("pdfjs-dist/legacy/build/pdf.mjs").RenderTask | undefined;
    (async () => {
      try {
        const pdfPage = await document.getPage(page);
        if (cancelled || !canvas.current) return;
        const original = pdfPage.getViewport({ scale: 1 });
        if (!(original.width > 0 && original.height > 0)) throw new Error("Invalid page dimensions");
        // Bound both dimensions and total allocation even for malformed page sizes.
        const scale = Math.min(2, 1200 / original.width, 1700 / original.height, Math.sqrt(2_000_000 / (original.width * original.height)));
        const viewport = pdfPage.getViewport({ scale });
        const target = canvas.current;
        target.width = Math.max(1, Math.floor(viewport.width));
        target.height = Math.max(1, Math.floor(viewport.height));
        task = pdfPage.render({ canvas: target, viewport });
        await task.promise;
        if (!cancelled) { setRendering(false); onPageRendered(page, document.numPages); }
      } catch {
        if (!cancelled) { setFailed(true); setRendering(false); }
      }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [document, page, onPageRendered]);

  function turn(next: number) {
    setRendering(true);
    setPage(next);
  }

  return <div className="space-y-3">
    <p className="text-sm text-mute">{variant === "packet" ? (de ? "Das zusammengesetzte Beispiel ist keine Druckfreigabe. Prüfen Sie jede Seite gegen das Original." : "Het samengestelde voorbeeld is geen drukakkoord. Vergelijk elke pagina met het origineel.") : variant === "addressSheet" ? (de ? "Vorschau des Adressblatts. Darstellung und Schriftarten können abweichen; dies ist keine Druckfreigabe." : "Voorbeeld van het adresblad. Weergave en lettertypen kunnen afwijken; dit is geen drukakkoord.") : (de ? "Vorschau der Originaldatei. Darstellung und Schriftarten können abweichen. Dies ist noch keine bestätigte Druckvorlage." : "Voorbeeld van het origineel. Weergave en lettertypen kunnen afwijken. Dit is nog geen goedgekeurde drukproef.")}</p>
    {failed ? <p role="alert" className="text-sm text-rose-700">{variant === "packet" ? (de ? "Vorschau nicht verfügbar. Laden Sie das Beispiel herunter." : "Voorbeeld niet beschikbaar. Download het voorbeeld.") : variant === "addressSheet" ? (de ? "Vorschau nicht verfügbar. Laden Sie das Adressblatt herunter." : "Voorbeeld niet beschikbaar. Download het adresblad.") : (de ? "Vorschau nicht verfügbar. Öffnen Sie das Original-PDF." : "Voorbeeld niet beschikbaar. Open de originele PDF.")}</p> : <>
      <div className="flex items-center justify-center gap-3 text-sm" aria-label={de ? "PDF-Seiten" : "PDF-pagina’s"}>
        <button type="button" disabled={!document || page <= 1 || rendering} onClick={() => turn(page - 1)} className="min-h-11 rounded-full border border-line px-4 disabled:opacity-40">{de ? "Zurück" : "Vorige"}</button>
        <span aria-live="polite">{de ? "Seite" : "Pagina"} {page} / {document?.numPages ?? "…"}</span>
        <button type="button" disabled={!document || page >= document.numPages || rendering} onClick={() => turn(page + 1)} className="min-h-11 rounded-full border border-line px-4 disabled:opacity-40">{de ? "Weiter" : "Volgende"}</button>
      </div>
      {rendering && <p role="status" className="text-center text-sm text-mute">{de ? "Seite wird geladen…" : "Pagina laden…"}</p>}
      <canvas ref={canvas} aria-label={variant === "packet" ? (de ? `Zusammengesetztes Beispiel, Seite ${page}` : `Samengesteld voorbeeld, pagina ${page}`) : variant === "addressSheet" ? (de ? `Adressblatt, Seite ${page}` : `Adresblad, pagina ${page}`) : (de ? `Original-PDF, Seite ${page}` : `Originele PDF, pagina ${page}`)} className="mx-auto block h-auto w-full max-w-[800px] bg-white shadow-sm ring-1 ring-line" />
    </>}
  </div>;
}
