"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Mail, Printer } from "lucide-react";
import type { jsPDF } from "jspdf";
import { DIN5008 as L, ENVELOPE_SPECS, type EnvelopeType, type PrintableLetter } from "@/lib/letters/layout";
import { typesetLetter } from "@/lib/letters/typeset";
import { downloadLetterPdf } from "@/lib/pdf/din5008-pdf";
import { Modal } from "@/components/ui/modal";
import { Button, IconButton, Spinner } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/provider";

const mm = (value: number) => `${value}mm`;
const WIDTH_PX = (L.pageWidthMm * 96) / 25.4;

/** The screen shows one scaled sheet; printing restores ALL sheets to 1:1 A4 size. */
export function DinA4Preview({
  letter,
  showWindow = true,
  showFoldMarks = true,
  envelope = "dl_window",
  printable = true,
  className = "",
}: {
  letter: PrintableLetter;
  showWindow?: boolean;
  showFoldMarks?: boolean;
  envelope?: EnvelopeType;
  printable?: boolean;
  className?: string;
}) {
  const { t, locale } = useI18n();
  const isDe = locale === "de";
  const wrapper = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [page, setPage] = useState(0);
  const [metrics, setMetrics] = useState<jsPDF | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const el = wrapper.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / WIDTH_PX);
    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    import("jspdf")
      .then(({ jsPDF: PDF }) => {
        if (active) setMetrics(new PDF({ unit: "mm", format: "a4" }));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  const layout = useMemo(() => (metrics ? typesetLetter(metrics, letter) : null), [metrics, letter]);
  const count = layout?.sheets.length ?? 1;
  const current = Math.min(page, count - 1);
  const signature = letter.sender.signatureDataUrl;
  const envelopeSpec = ENVELOPE_SPECS[envelope];
  const renderFoldGuides = showFoldMarks && envelopeSpec.folded;

  return (
    <div ref={wrapper} className={`w-full min-w-0 ${className}`}>
      {!layout && (
        <div
          aria-busy={!failed}
          className="grid aspect-[210/297] place-content-center rounded-2xl border border-line bg-white p-6 text-sm text-mute"
        >
          {failed ? t("admin.printFailed") : <Spinner />}
        </div>
      )}
      {layout && !layout.windowFits && (
        <p className="no-print mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t("gen.addressTooLong")}
        </p>
      )}
      {layout && count > 1 && (
        <div className="no-print mb-3 flex items-center justify-center gap-3 rounded-full border border-line bg-white p-1 text-xs font-semibold tabular-nums">
          <IconButton label={t("gen.prevPage")} disabled={!current} onClick={() => setPage(current - 1)}>
            <ChevronLeft size={16} aria-hidden />
          </IconButton>
          <span aria-live="polite">{t("gen.pageOf", { page: current + 1, total: count })}</span>
          <IconButton label={t("gen.nextPage")} disabled={current + 1 === count} onClick={() => setPage(current + 1)}>
            <ChevronRight size={16} aria-hidden />
          </IconButton>
        </div>
      )}
      {layout && (
        <div id={printable ? "print-area" : undefined} data-window-fits={layout.windowFits} data-envelope={envelope}>
          {layout.sheets.map((sheet, index) => (
            <div
              key={index}
              className={`din-frame relative aspect-[210/297] w-full overflow-hidden rounded-[1.2rem] bg-white shadow-[0_24px_60px_-34px_#16151a55] ring-1 ring-line-strong ${
                index !== current ? "hidden" : ""
              }`}
            >
              <div
                className="din-sheet absolute top-0 left-0 origin-top-left bg-white text-black"
                style={{
                  width: mm(L.pageWidthMm),
                  height: mm(L.pageHeightMm),
                  transform: `scale(${scale})`,
                  fontFamily: "Helvetica, Arial, sans-serif",
                  letterSpacing: 0,
                }}
              >
                {/* Physical DIN 5008 Falzmarken (105 mm, 210 mm) & Lochmarke (148.5 mm) */}
                {index === 0 &&
                  showFoldMarks &&
                  envelopeSpec.folded &&
                  [L.foldMark1Mm, L.punchMarkMm, L.foldMark2Mm].map((top) => (
                    <span
                      key={top}
                      className="absolute left-0"
                      style={{
                        top: mm(top),
                        width: mm(top === L.punchMarkMm ? 7 : 5),
                        borderTop: "0.25mm solid #8f8f99",
                      }}
                      aria-hidden
                    />
                  ))}

                {/* Full-width subtle fold guide lines for instant visual clarity (screen only) */}
                {index === 0 &&
                  renderFoldGuides &&
                  [
                    { top: L.foldMark1Mm, label: isDe ? "Falz 1 · 105 mm" : "Vouwlijn 1 · 105 mm" },
                    { top: L.foldMark2Mm, label: isDe ? "Falz 2 · 210 mm" : "Vouwlijn 2 · 210 mm" },
                  ].map((guide) => (
                    <div
                      key={guide.label}
                      className="no-print pointer-events-none absolute inset-x-0 border-t border-dashed border-brand-400/55"
                      style={{ top: mm(guide.top) }}
                      aria-hidden
                    >
                      <span className="absolute right-2 -top-3.5 rounded bg-brand-50/95 px-1.5 py-0.5 text-[5.5pt] font-semibold tracking-wide text-brand-700">
                        {guide.label}
                      </span>
                    </div>
                  ))}

                {/* C4 unfolded badge when customer chooses large A4 window envelope */}
                {index === 0 && !envelopeSpec.folded && showWindow && (
                  <div
                    className="no-print pointer-events-none absolute right-5 top-5 rounded-full border border-emerald-300 bg-emerald-50/95 px-2.5 py-1 text-[6pt] font-semibold text-emerald-800"
                    aria-hidden
                  >
                    {isDe ? "C4 · Ungefaltet versendet" : "C4 · Ongevouwen verstuurd"}
                  </div>
                )}

                {/* Address window overlay matching DIN 5008 Form B (20, 45, 85 × 45 mm) */}
                {index === 0 && showWindow && (
                  <div
                    className="no-print pointer-events-none absolute border border-dashed border-accent/65 bg-brand-50/45"
                    aria-hidden
                    style={{
                      top: mm(L.windowTopMm),
                      left: mm(L.windowLeftMm),
                      height: mm(L.windowHeightMm),
                      width: mm(L.windowWidthMm),
                    }}
                  >
                    <span className="absolute right-1.5 bottom-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[5.6pt] font-semibold text-accent-deep shadow-xs">
                      {envelope === "c4_window"
                        ? "C4 · 85 × 45 mm"
                        : isDe
                          ? "DIN lang · 85 × 45 mm"
                          : "DIN lang · 85 × 45 mm"}
                    </span>
                  </div>
                )}

                {sheet.lines.map(({ text, kind, x, y, size }, i) => (
                  <div
                    key={i}
                    data-block={kind}
                    className="absolute leading-none whitespace-pre"
                    style={{
                      left: mm(x),
                      top: mm(y),
                      fontSize: `${size}pt`,
                      fontWeight: kind === "subject" ? 700 : 400,
                      color: kind === "sender" ? "#5f5f5f" : kind === "info" ? "#4b4b4b" : "black",
                      ...(kind === "sender"
                        ? { width: mm(L.addressWidthMm), height: "4.5mm", borderBottom: "0.15mm solid #c8c8c8" }
                        : {}),
                    }}
                  >
                    {text}
                  </div>
                ))}
                {sheet.signatureY !== undefined && signature && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={signature}
                    alt=""
                    className="absolute"
                    style={{
                      top: mm(sheet.signatureY),
                      left: mm(L.marginLeftMm),
                      width: mm(L.signatureWidthMm),
                      height: mm(L.signatureHeightMm),
                    }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DinA4PreviewModal({
  open,
  onClose,
  title,
  letter,
  fileName,
  initialEnvelope = "dl_window",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  letter: PrintableLetter | null;
  fileName: string;
  initialEnvelope?: EnvelopeType;
}) {
  const { t, locale } = useI18n();
  const isDe = locale === "de";
  const toast = useToast();
  const [showWindow, setShowWindow] = useState(true);
  const [showFoldMarks, setShowFoldMarks] = useState(true);
  const [envelope, setEnvelope] = useState<EnvelopeType>(initialEnvelope);
  const [downloading, setDownloading] = useState(false);

  async function onDownload() {
    if (!letter) return;
    setDownloading(true);
    try {
      await downloadLetterPdf(letter, fileName);
    } catch {
      toast.error(t("admin.printFailed"));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Modal
      open={open && letter !== null}
      onClose={onClose}
      title={title}
      description={
        envelope === "dl_window"
          ? isDe
            ? "DIN 5008 mit Falzmarken (105 & 210 mm) für den kleinen Fensterumschlag DIN lang."
            : "DIN 5008 met vouwlijnen (105 & 210 mm) voor de kleine vensterenvelop DIN lang."
          : isDe
            ? "Ungefalteter Versand im großen A4-Fensterumschlag (C4) für Verträge & Bewerbungen."
            : "Ongevouwen verzending in de grote A4-vensterenvelop (C4) voor contracten & sollicitaties."
      }
      size="lg"
      footer={
        <>
          <div className="mr-auto flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <input
                type="checkbox"
                checked={showWindow}
                onChange={(event) => setShowWindow(event.target.checked)}
                className="size-4"
              />
              {t("gen.toggleWindow")}
            </label>
            {envelope === "dl_window" && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
                <input
                  type="checkbox"
                  checked={showFoldMarks}
                  onChange={(event) => setShowFoldMarks(event.target.checked)}
                  className="size-4"
                />
                {isDe ? "Falzlinien" : "Vouwlijnen"}
              </label>
            )}
          </div>
          <Button variant="outline" onClick={() => window.print()} icon={<Printer className="size-4" aria-hidden />}>
            {t("common.print")}
          </Button>
          <Button loading={downloading} onClick={onDownload} icon={<Download className="size-4" aria-hidden />}>
            {t("admin.downloadPdf")}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {(["dl_window", "c4_window"] as const).map((key) => {
          const active = envelope === key;
          const label =
            key === "dl_window"
              ? isDe
                ? "DIN lang Fenster (Standard)"
                : "DIN lang venster (standaard)"
              : isDe
                ? "C4 A4-Fenster (ungefaltet)"
                : "C4 A4-venster (ongevouwen)";
          return (
            <button
              key={key}
              type="button"
              onClick={() => setEnvelope(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-brand-600 bg-brand-50 text-brand-700"
                  : "border-line-strong bg-white text-mute hover:text-ink"
              }`}
            >
              <Mail className="size-3.5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      {letter && (
        <DinA4Preview
          letter={letter}
          showWindow={showWindow}
          showFoldMarks={showFoldMarks}
          envelope={envelope}
          className="mx-auto max-w-xl"
        />
      )}
    </Modal>
  );
}
