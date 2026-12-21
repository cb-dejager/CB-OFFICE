"use client";

import { useEffect, useState } from "react";
import { OriginalPreview } from "@/components/postal/original-preview";

const ignorePage = () => {};
type Preview = { sender: string; recipient: string; file: File; url: string };

/** Local, optional experiment. No letter pages or print approval are produced. */
export function AddressSheetPreview({ sender, recipient, de }: { sender: string; recipient: string; de: boolean }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function create() {
    if (busy) return;
    setBusy(true); setError(""); setPreview(null);
    try {
      const { createAddressSheet, AddressSheetError } = await import("@/lib/postal/address-sheet");
      try {
        const data = createAddressSheet({ senderAddress: sender, recipientAddress: recipient });
        const file = new File([new Uint8Array(data)], "adresblad.pdf", { type: "application/pdf" });
        setPreview({ sender, recipient, file, url: URL.createObjectURL(file) });
      } catch (err) {
        if (!(err instanceof AddressSheetError)) throw err;
        setError(err.code === "unsupported_characters"
          ? (de ? "Dieses Adressblatt unterstützt derzeit nur lateinische Zeichen. Nicht unterstützte Zeichen werden nicht ersetzt." : "Dit adresblad ondersteunt momenteel alleen Latijnse tekens. Niet-ondersteunde tekens worden niet vervangen.")
          : err.code === "line_too_long"
            ? (de ? "Eine Adresszeile ist zu lang für das Adressblatt. Bitte kürzen oder manuell umbrechen." : "Een adresregel past niet op het adresblad. Maak de regel korter of breek deze zelf af.")
            : err.code === "too_many_lines"
              ? (de ? "Eine Adresse hat mehr als sechs Zeilen." : "Een adres heeft meer dan zes regels.")
              : (de ? "Bitte beide Adressen ohne leere Zwischenzeilen eingeben." : "Vul beide adressen in zonder lege tussenregels."));
      }
    } catch { setError(de ? "Das Adressblatt konnte nicht erstellt werden." : "Het adresblad kon niet worden gemaakt."); }
    finally { setBusy(false); }
  }
  const current = preview && preview.sender === sender && preview.recipient === recipient ? preview : null;
  return <div className="space-y-3 rounded-xl border border-line p-4">
    <h3 className="font-semibold">{de ? "Adressblatt ausprobieren" : "Adresblad uitproberen"}</h3>
    <p className="text-sm leading-relaxed text-mute">{de ? "Optional: Erstellen Sie lokal ein separates A4-Adressblatt aus den aktuell eingegebenen Adressen. Es enthält nicht Ihren Brief und ist noch keine Druckvorlage. Sichtbarkeit im Umschlagfenster und Zustellbarkeit sind nicht geprüft." : "Optioneel: maak lokaal een apart A4-adresblad van de ingevulde adressen. Het bevat niet je brief en is nog geen drukproef. Zichtbaarheid in het envelopvenster en bezorgbaarheid zijn niet gecontroleerd."}</p>
    <button type="button" onClick={create} disabled={busy} className="min-h-11 rounded-full border border-line px-5 py-2 text-sm font-semibold disabled:opacity-50">{busy ? (de ? "Wird erstellt…" : "Maken…") : (de ? "Adressblatt anzeigen" : "Adresblad bekijken")}</button>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {current && <div className="space-y-3"><a href={current.url} download="adresblad.pdf" className="inline-block text-sm font-semibold text-accent underline">{de ? "Nur das Adressblatt herunterladen" : "Alleen het adresblad downloaden"}</a><OriginalPreview key={current.url} file={current.file} variant="addressSheet" onPageRendered={ignorePage} /></div>}
  </div>;
}
