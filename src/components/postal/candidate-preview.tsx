"use client";

import { useEffect, useState } from "react";
import { OriginalPreview } from "@/components/postal/original-preview";
import type { PacketInspection } from "@/lib/postal/candidate-packet";

const ignorePage = () => {};
type Preview = { sender: string; recipient: string; source: File; file: File; url: string };

/** Client-side experiment: there is no approval, persistent artifact or order. */
export function CandidatePreview({ source, pages, inspection, sender, recipient, de }: {
  source: File; pages: number; inspection: PacketInspection; sender: string; recipient: string; de: boolean;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function create() {
    if (busy) return;
    setBusy(true); setPreview(null); setError("");
    try {
      const [{ createCandidatePacket, CandidatePacketError }, { AddressSheetError }] = await Promise.all([
        import("@/lib/postal/candidate-packet"), import("@/lib/postal/address-sheet"),
      ]);
      try {
        const bytes = await createCandidatePacket({ source: new Uint8Array(await source.arrayBuffer()), expectedPages: pages, inspection, senderAddress: sender, recipientAddress: recipient });
        const file = new File([new Uint8Array(bytes)], "samengesteld-voorbeeld.pdf", { type: "application/pdf" });
        setPreview({ sender, recipient, source, file, url: URL.createObjectURL(file) });
      } catch (err) {
        if (err instanceof AddressSheetError) setError(de ? "Die Adressen passen nicht auf das Adressblatt oder enthalten nicht unterstützte Zeichen. Prüfen Sie sie zuerst mit dem Adressblatt." : "De adressen passen niet op het adresblad of bevatten niet-ondersteunde tekens. Controleer ze eerst met het adresblad.");
        else if (err instanceof CandidatePacketError && err.code === "unsupported_pdf") setError(de ? "Dieses PDF kann nicht sicher für das Beispiel kopiert werden (z. B. wegen Format, Drehung, Formular, Anmerkungen oder Aktionen). Das Original bleibt erhalten." : "Deze PDF kan niet veilig voor het voorbeeld worden gekopieerd (bijvoorbeeld door formaat, rotatie, formulier, annotaties of acties). Het origineel blijft behouden.");
        else if (err instanceof CandidatePacketError && err.code === "too_large") setError(de ? "Die Datei ist für dieses Beispiel zu groß." : "Het bestand is te groot voor dit voorbeeld.");
        else throw err;
      }
    } catch { setError(de ? "Das Beispiel konnte nicht erstellt werden." : "Het voorbeeld kon niet worden gemaakt."); }
    finally { setBusy(false); }
  }
  const current = preview && preview.source === source && preview.sender === sender && preview.recipient === recipient ? preview : null;
  return <section aria-label={de ? "Zusammengesetztes Beispiel" : "Samengesteld voorbeeld"} className="space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-4">
    <h3 className="font-semibold">{de ? "Zusammengesetztes Beispiel" : "Samengesteld voorbeeld"}</h3>
    <p className="text-sm leading-relaxed text-brand-900">{de ? "Ein experimentelles PDF: zuerst ein zusätzliches Adressblatt, danach Kopien Ihrer Briefseiten. Die Datei wird nur lokal im Browser erstellt. Format, Bilder, Schriften, Unterschriften und Seiten können beim Kopieren abweichen. Vergleichen Sie jede Seite mit dem Original. Kein bestätigter Druck und keine Bestellung." : "Een experimentele PDF: eerst een extra adresblad, daarna kopieën van je briefpagina’s. Het bestand wordt alleen lokaal in je browser gemaakt. Opmaak, afbeeldingen, lettertypen, handtekeningen en pagina’s kunnen bij het kopiëren afwijken. Vergelijk elke pagina met het origineel. Dit is geen drukakkoord of bestelling."}</p>
    <button type="button" onClick={create} disabled={busy} className="min-h-11 rounded-full border border-line bg-white px-5 py-2 text-sm font-semibold disabled:opacity-50">{busy ? (de ? "Wird erstellt…" : "Maken…") : (de ? "Beispiel erstellen" : "Voorbeeld maken")}</button>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {current && <div className="space-y-3"><a href={current.url} download="samengesteld-voorbeeld.pdf" className="inline-block text-sm font-semibold text-accent underline">{de ? "Beispiel herunterladen" : "Voorbeeld downloaden"}</a><OriginalPreview key={current.url} file={current.file} variant="packet" onPageRendered={ignorePage} /></div>}
  </section>;
}
