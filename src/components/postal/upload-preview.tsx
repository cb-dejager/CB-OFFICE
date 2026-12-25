"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, FileText, Info, Upload } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useAppUser } from "@/components/auth/app-session";
import { ApiError, api, getFallbackSessionToken, USER_SESSION_HEADER } from "@/lib/api-client";
import { Button } from "@/components/ui";
import { Modal } from "@/components/ui/modal";
import { useCollection } from "@/hooks/use-collection";
import { OriginalPreview } from "@/components/postal/original-preview";
import { SourceSnapshots } from "@/components/postal/source-snapshots";
import { AddressSheetPreview } from "@/components/postal/address-sheet-preview";
import { CandidatePreview } from "@/components/postal/candidate-preview";
import { labelledAddressHints, parseAddressHint } from "@/lib/postal/address-hints";
import { PickupNotice } from "@/components/postal/pickup-notice";
import { WhyCheaperCard } from "@/components/postal/why-cheaper-card";

const MAX_FILE = 10 * 1024 * 1024;
type Result = { text: string; pages: number; inspection: { nonA4PortraitPages: number[]; pagesWithAnnotations: number[]; hasDocumentActions: boolean } };
type SavedDraft = { id: string; filename: string; pdfSize: number; pageCount: number; createdAt: string; senderAddress: string; recipientAddress: string; revision: number; sourceReviewedAt: string | null; sourceReviewedRevision: number | null };

/** An inspection prototype, not an order or a print-ready conversion. */
export function UploadPreview({ initialDraftId }: { initialDraftId?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const user = useAppUser();
  const isDemo = user?.email.toLowerCase() === "demo@postai.app";
  const de = locale === "de";
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sender, setSender] = useState("");
  const [recipient, setRecipient] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeDraft, setActiveDraft] = useState<{ id: string; revision: number; sender: string; recipient: string; reviewed: boolean } | null>(null);
  const [viewed, setViewed] = useState<{ total: number; pages: number[] }>({ total: 0, pages: [] });
  const [acknowledged, setAcknowledged] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [guestCheckoutBusy, setGuestCheckoutBusy] = useState(false);
  const [guestCheckoutError, setGuestCheckoutError] = useState("");
  const [draftError, setDraftError] = useState("");
  const [draftMessage, setDraftMessage] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedDraft | null>(null);
  const requestedDraft = useRef(initialDraftId);
  const drafts = useCollection<SavedDraft>("/api/letter-drafts");

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const recordPage = useCallback((page: number, total: number) => {
    setViewed((current) => {
      if (current.total === total && current.pages.includes(page)) return current;
      return { total, pages: [...(current.total === total ? current.pages : []), page] };
    });
  }, []);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy || saving || opening || reviewing || snapshotBusy) return;
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const data = await api<Result>("/api/letter-import", { method: "POST", body });
      setResult(data);
      if (!activeDraft && !sender && !recipient) {
        const hints = labelledAddressHints(data.text);
        setSender(hints.sender ?? "");
        setRecipient(hints.recipient ?? "");
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(code === "no_text"
        ? (de ? "Dieses PDF enthält keinen lesbaren Text. Gescannte Dokumente werden noch nicht unterstützt." : "Deze PDF bevat geen leesbare tekst. Gescande documenten worden nog niet ondersteund.")
        : (de ? "Das PDF konnte nicht verarbeitet werden. Prüfen Sie Datei und Seitenzahl und versuchen Sie es erneut." : "De PDF kon niet worden verwerkt. Controleer het bestand en het aantal pagina’s en probeer opnieuw."));
    } finally {
      setBusy(false);
    }
  }

  async function continueToGuestOrder() {
    if (!file || guestCheckoutBusy || isDemo || busy || saving || reviewing || snapshotBusy || opening) return;
    setGuestCheckoutBusy(true);
    setGuestCheckoutError("");
    try {
      const body = new FormData();
      const pdf = file.type === "application/pdf" ? file : new File([file], file.name, { type: "application/pdf" });
      body.append("file", pdf);
      const created = await api<{ revision: number }>("/api/guest-checkout/draft", { method: "POST", body });
      // Take along the addresses that were just checked here. When they are not
      // complete yet, the order page simply asks for them.
      const from = parseAddressHint(sender);
      const to = parseAddressHint(recipient);
      if (from || to) {
        await api("/api/guest-checkout/draft", { method: "PATCH", json: {
          revision: created.revision,
          sender: { name: "", street: "", postalCode: "", city: "", country: from?.country ?? "NL", phone: "", ...from, email: user?.email ?? "" },
          recipient: { name: to?.name ?? "", line1: to?.street ?? "", line2: to ? `${to.postalCode} ${to.city}` : "", country: to?.country ?? "DE" },
        } }).catch(() => undefined);
      }
      router.push("/bestellen");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "generic";
      setGuestCheckoutError(code === "no_text" ? t("guestOrder.error.noText") : code === "too_many_pages" ? t("guestOrder.error.pages") : t("guestOrder.error.upload"));
    } finally {
      setGuestCheckoutBusy(false);
    }
  }

  async function saveDraft() {
    if (!file || !result || saving || reviewing || snapshotBusy || isDemo) return;
    setSaving(true); setDraftError(""); setDraftMessage("");
    try {
      if (activeDraft) {
        const updated = await api<{ id: string; revision: number }>(`/api/letter-drafts/${activeDraft.id}`, {
          method: "PATCH", json: { senderAddress: sender, recipientAddress: recipient, revision: activeDraft.revision },
        });
        setActiveDraft({ id: updated.id, revision: updated.revision, sender, recipient, reviewed: false });
      } else {
        const body = new FormData();
        body.append("file", file); body.append("senderAddress", sender); body.append("recipientAddress", recipient);
        const created = await api<SavedDraft>("/api/letter-drafts", { method: "POST", body });
        setActiveDraft({ id: created.id, revision: created.revision, sender, recipient, reviewed: false });
      }
      setAcknowledged(false);
      setDraftMessage(de ? "Entwurf gespeichert." : "Concept opgeslagen.");
      await drafts.reload();
    } catch (err) {
      setDraftError(err instanceof ApiError && err.code === "draft_limit"
        ? (de ? "Maximal fünf Entwürfe. Löschen Sie zuerst einen Entwurf." : "Maximaal vijf concepten. Verwijder eerst een concept.")
        : err instanceof ApiError && err.code === "draft_changed"
          ? (de ? "Der Entwurf wurde anderweitig geändert. Öffnen Sie ihn erneut; kopieren Sie zuvor ungespeicherte Änderungen." : "Dit concept is elders gewijzigd. Open het opnieuw; kopieer eerst eventuele niet-opgeslagen wijzigingen.")
          : (de ? "Speichern fehlgeschlagen. Bitte versuchen Sie es erneut." : "Opslaan mislukt. Probeer het opnieuw."));
      if (err instanceof ApiError && err.code === "draft_changed") await drafts.reload();
    } finally { setSaving(false); }
  }

  async function deleteDraft(id: string) {
    setPendingDelete(null);
    if (reviewing || saving || opening || busy || snapshotBusy) return;
    setDraftError(""); setDraftMessage("");
    try {
      await api(`/api/letter-drafts/${id}`, { method: "DELETE" });
      if (activeDraft?.id === id) setActiveDraft(null);
      setDraftMessage(de ? "Entwurf gelöscht." : "Concept verwijderd.");
      await drafts.reload();
    } catch { setDraftError(de ? "Löschen fehlgeschlagen." : "Verwijderen mislukt."); }
  }

  async function fetchDraft(id: string): Promise<Blob> {
    const headers = new Headers();
    const token = getFallbackSessionToken();
    if (token) headers.set(USER_SESSION_HEADER, token);
    const response = await fetch(`/api/letter-drafts/${id}`, { headers, credentials: "same-origin", cache: "no-store", redirect: "error" });
    if (!response.ok) throw new Error("download failed");
    return response.blob();
  }

  async function openDraft(draft: SavedDraft) {
    if (opening || busy || saving || reviewing || snapshotBusy) return;
    setOpening(draft.id); setDraftError(""); setDraftMessage("");
    try {
      const blob = await fetchDraft(draft.id);
      const original = new File([blob], draft.filename, { type: "application/pdf" });
      setResult(null); setSender(draft.senderAddress); setRecipient(draft.recipientAddress); setError("");
      setViewed({ total: 0, pages: [] }); setAcknowledged(false);
      setFile(original); setUrl(URL.createObjectURL(original)); setActiveDraft({ id: draft.id, revision: draft.revision, sender: draft.senderAddress, recipient: draft.recipientAddress, reviewed: draft.sourceReviewedRevision === draft.revision && Boolean(draft.sourceReviewedAt) });
      setDraftMessage(de ? "Original geöffnet. Prüfen Sie den Text erneut, um Adressen zu sehen." : "Origineel geopend. Controleer de tekst opnieuw om adressen te zien.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setDraftError(de ? "Öffnen fehlgeschlagen." : "Openen mislukt."); }
    finally { setOpening(null); }
  }

  // Mijn Post links to one specific PDF; open that one instead of only the list.
  useEffect(() => {
    if (drafts.status !== "ready" || !requestedDraft.current) return;
    const draft = drafts.items.find((item) => item.id === requestedDraft.current);
    requestedDraft.current = undefined;
    if (!draft) return;
    const timer = window.setTimeout(() => void openDraft(draft), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the list first arrives
  }, [drafts.status]);

  const addressesSaved = Boolean(activeDraft && activeDraft.sender === sender && activeDraft.recipient === recipient && sender.trim() && recipient.trim());
  const allPagesViewed = viewed.total > 0 && viewed.pages.length === viewed.total;
  const journeyStep = activeDraft && addressesSaved ? 3 : result ? 2 : file ? 1 : 0;

  async function reviewSource() {
    if (!file || !activeDraft || !result || !addressesSaved || !allPagesViewed || !acknowledged || reviewing || snapshotBusy) return;
    setReviewing(true); setDraftError(""); setDraftMessage("");
    try {
      if (!globalThis.crypto?.subtle) throw new Error("secure context required");
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      await api(`/api/letter-drafts/${activeDraft.id}/source-review`, {
        method: "POST", json: { revision: activeDraft.revision, sha256, acknowledged: true },
      });
      setActiveDraft({ ...activeDraft, reviewed: true });
      setDraftMessage(de ? "Original und Adressen als geprüft markiert. Noch keine Druckfreigabe." : "Origineel en adressen als gecontroleerd gemarkeerd. Nog geen drukakkoord.");
      await drafts.reload();
    } catch (err) {
      setDraftError(err instanceof ApiError && err.code === "review_not_current"
        ? (de ? "Der Entwurf oder das Original wurde geändert. Öffnen und prüfen Sie ihn erneut." : "Het concept of origineel is gewijzigd. Open en controleer het opnieuw.")
        : (de ? "Die Prüfung konnte nicht gespeichert werden. Bitte HTTPS verwenden und erneut versuchen." : "De controle kon niet worden opgeslagen. Gebruik HTTPS en probeer opnieuw."));
      if (err instanceof ApiError && err.code === "review_not_current") await drafts.reload();
    } finally { setReviewing(false); }
  }

  async function downloadDraft(id: string) {
    setDraftError("");
    try {
      const objectUrl = URL.createObjectURL(await fetchDraft(id));
      const link = document.createElement("a"); link.href = objectUrl; link.download = "brief.pdf"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch { setDraftError(de ? "Herunterladen fehlgeschlagen." : "Downloaden mislukt."); }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div>
        <p className="eyebrow">{de ? "Meine Post" : "Mijn Post"}</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">{de ? "Eigenen Brief hochladen" : "Eigen brief uploaden"}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">{de ? "Speichern Sie einen fertigen Brief als PDF in Ihrem Konto oder lassen Sie ihn direkt per Post versenden." : "Bewaar een brief die al af is als PDF in je account, of laat hem meteen per post versturen."}</p>
      </div>
      <div className="flex gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-4 text-sm leading-relaxed text-ink-2">
        <Info className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
        <p>{de ? "Ihre PDF wird erst gespeichert, wenn Sie auf „Als Entwurf speichern“ tippen. Gedruckt und versendet wird erst, wenn Sie bestellen und bezahlen." : "Je PDF wordt pas bewaard als je op ‘Als concept opslaan’ tikt. Printen en versturen gebeurt pas als je bestelt en betaalt."}</p>
      </div>
      <ol aria-label={de ? "Ablauf" : "Stappen"} className="grid grid-cols-3 gap-2">
        {[
          de ? "PDF wählen" : "PDF kiezen",
          de ? "Angaben prüfen" : "Gegevens controleren",
          de ? "Entwurf speichern" : "Concept opslaan",
        ].map((label, index) => {
          const completed = journeyStep > index || (index === 2 && Boolean(activeDraft));
          const current = !activeDraft && journeyStep === index;
          return <li key={label} aria-current={current ? "step" : undefined} className={`flex min-w-0 items-center gap-1.5 rounded-xl border p-2 text-xs font-semibold leading-tight ${current ? "border-accent/40 bg-brand-50 text-accent-deep" : completed ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-line bg-white text-mute"}`}>
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white">{completed ? <Check size={13} aria-hidden /> : index + 1}</span>
            <span>{label}</span>
          </li>;
        })}
      </ol>
      <form onSubmit={inspect} className="space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 className="block text-lg font-bold text-ink">{de ? "Schritt 1: Brief auswählen" : "Stap 1: Kies je brief"}</h2>
        <p id="pdf-help" className="text-sm leading-relaxed text-mute">{de ? "PDF mit auswählbarem Text – ein Scan oder Foto im PDF funktioniert noch nicht. Höchstens 10 MB und 20 Seiten. Zur Prüfung wird die Datei an PostAI übertragen; gespeichert wird sie nur, wenn Sie danach ausdrücklich auf Entwurf speichern tippen." : "PDF met tekst die je kunt selecteren; een scan of foto in een PDF werkt nog niet. Maximaal 10 MB en 20 pagina’s. Voor de controle sturen we het bestand naar PostAI. We bewaren het pas als je daarna op Concept opslaan tikt."}</p>
        <div className="flex flex-wrap items-center gap-3">
        <input id="letter-pdf" type="file" accept="application/pdf,.pdf" aria-describedby="pdf-help" disabled={busy || saving || reviewing || snapshotBusy || Boolean(opening)} className="peer sr-only" onChange={(event) => {
          const selected = event.target.files?.[0] ?? null;
          setResult(null); setSender(""); setRecipient(""); setUrl(null); setActiveDraft(null); setViewed({ total: 0, pages: [] }); setAcknowledged(false); setDraftError(""); setDraftMessage("");
          if (selected && ((selected.type !== "application/pdf" && !(selected.type === "" && /\.pdf$/i.test(selected.name))) || selected.size > MAX_FILE || selected.size === 0)) {
            event.target.value = "";
            setFile(null);
            setError(de ? "Bitte wählen Sie eine PDF-Datei bis 10 MB." : "Kies een PDF-bestand van maximaal 10 MB.");
          } else { setFile(selected); setUrl(selected ? URL.createObjectURL(selected) : null); setError(""); }
        }} />
        <label htmlFor="letter-pdf" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-brand-50 px-5 text-sm font-bold text-accent-deep peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-not-allowed peer-disabled:opacity-50"><FileText size={17} aria-hidden />{de ? "PDF auswählen" : "Kies een PDF"}</label>
        <span className="min-w-0 break-all text-sm text-mute" aria-live="polite">{file ? file.name : (de ? "Noch keine Datei ausgewählt" : "Nog geen bestand gekozen")}</span>
        </div>
        <button type="submit" disabled={!file || busy || saving || reviewing || snapshotBusy || Boolean(opening)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          <Upload size={16} aria-hidden />{busy ? (de ? "PDF wird gelesen…" : "PDF wordt gelezen…") : (de ? "PDF lesen und Angaben zeigen" : "PDF lezen en gegevens tonen")}
        </button>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </form>
      {file && <section className="space-y-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">{t("uploadPreview.orderHeading")}</h2>
        <p className="max-w-2xl text-sm leading-relaxed text-mute">{t("uploadPreview.orderText")}</p>
        {isDemo ? <p className="text-sm text-brand-800">{t("uploadPreview.orderDemoDisabled")}</p> : <button type="button" onClick={() => void continueToGuestOrder()} disabled={guestCheckoutBusy || busy || saving || reviewing || snapshotBusy || Boolean(opening)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-graphite px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {guestCheckoutBusy ? t("uploadPreview.ordering") : t("uploadPreview.orderContinue")}<ArrowRight size={16} aria-hidden />
        </button>}
        {guestCheckoutError && <p role="alert" className="text-sm text-rose-800">{guestCheckoutError}</p>}
      </section>}
      {file && url && <section className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><FileText size={19} aria-hidden />{de ? "Originaldatei" : "Origineel bestand"}</h2>
        <p className="break-all text-sm text-mute">{file.name}</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-accent underline">{de ? "Original-PDF öffnen" : "Originele PDF openen"}</a>
        <OriginalPreview key={url} file={file} onPageRendered={recordPage} />
      </section>}
      {result && <section className="space-y-5 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold">{de ? "Schritt 2: Erkannte Angaben prüfen" : "Stap 2: Controleer de gevonden gegevens"} · {result.pages} {result.pages === 1 ? (de ? "Seite" : "pagina") : (de ? "Seiten" : "pagina’s")}</h2>
        <div className="rounded-xl bg-brand-50 p-4 text-sm leading-relaxed text-brand-900" role="status">
          <p className="font-semibold">{de ? "Technische Vorprüfung (keine Druckfreigabe)" : "Technische voorcontrole (geen drukakkoord)"}</p>
          <p>{result.inspection.nonA4PortraitPages.length
            ? (de ? `Nicht A4-Hochformat: Seite(n) ${result.inspection.nonA4PortraitPages.join(", ")}.` : `Geen A4-staand: pagina('s) ${result.inspection.nonA4PortraitPages.join(", ")}.`)
            : (de ? "Die Seitenmaße entsprechen A4-Hochformat." : "De paginaformaten komen overeen met A4-staand.")}</p>
          {result.inspection.pagesWithAnnotations.length > 0 && <p>{de ? `Anmerkungen oder Formularfelder auf Seite(n) ${result.inspection.pagesWithAnnotations.join(", ")}: Darstellung beim Drucken kann abweichen.` : `Annotaties of formuliervelden op pagina('s) ${result.inspection.pagesWithAnnotations.join(", ")}: de afdruk kan afwijken.`}</p>}
          {result.inspection.hasDocumentActions && <p>{de ? "Das PDF enthält Dokumentaktionen, die nicht ausgeführt werden." : "De PDF bevat documentacties die niet worden uitgevoerd."}</p>}
          <p>{de ? "Ränder, Schriftarten, Bilder und vollständige Druckdarstellung sind damit nicht geprüft." : "Marges, lettertypen, afbeeldingen en volledige drukweergave zijn hiermee niet gecontroleerd."}</p>
        </div>
        <p className="text-sm leading-relaxed text-mute">{de ? "Vorschläge können fehlen oder falsch sein. Bitte gleichen Sie alle Angaben mit dem Original ab. Änderungen werden erst gespeichert, wenn Sie den Entwurf speichern." : "Suggesties kunnen ontbreken of onjuist zijn. Vergelijk alle gegevens met het origineel. Aanpassingen worden pas opgeslagen als je het concept opslaat."}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label htmlFor="sender-hint" className="space-y-2 text-sm font-semibold"><span>{de ? "Absender" : "Verzender"}</span><textarea id="sender-hint" rows={4} maxLength={1000} disabled={saving || reviewing || snapshotBusy} value={sender} onChange={(event) => { setSender(event.target.value); setAcknowledged(false); }} className="block w-full rounded-xl border border-line p-3 font-normal" /></label>
          <label htmlFor="recipient-hint" className="space-y-2 text-sm font-semibold"><span>{de ? "Empfänger" : "Ontvanger"}</span><textarea id="recipient-hint" rows={4} maxLength={1000} disabled={saving || reviewing || snapshotBusy} value={recipient} onChange={(event) => { setRecipient(event.target.value); setAcknowledged(false); }} className="block w-full rounded-xl border border-line p-3 font-normal" /></label>
        </div>
        <AddressSheetPreview sender={sender} recipient={recipient} de={de} />
        {file && <CandidatePreview key={file.name + file.size} source={file} pages={result.pages} inspection={result.inspection} sender={sender} recipient={recipient} de={de} />}
        <details className="text-sm"><summary className="cursor-pointer font-semibold">{de ? "Erkannten Text anzeigen" : "Herkende tekst tonen"}</summary><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-canvas p-4 font-sans text-xs leading-relaxed">{result.text}</pre></details>
        <div className="space-y-3 rounded-xl border border-line p-4">
          <h3 className="font-semibold text-ink">{de ? "Schritt 3: Als Entwurf speichern (optional)" : "Stap 3: Opslaan als concept (optioneel)"}</h3>
          <p className="text-sm leading-relaxed text-mute">{de ? "Speichern Sie nur, wenn Sie Original-PDF und Absender- sowie Empfängeradresse in Ihrem Konto behalten möchten (höchstens fünf Dateien). Sie bleiben bis zum Löschen gespeichert; Sicherungskopien können länger bestehen." : "Sla alleen op als je de originele PDF en afzender- en ontvangeradres in je account wilt bewaren (maximaal vijf bestanden). Ze blijven staan tot je ze verwijdert; back-ups kunnen langer bestaan."}</p>
          {isDemo && <p className="text-sm text-brand-700">{de ? "Das Demo-Konto ist gemeinsam genutzt. Speichern ist dort deaktiviert; bitte keine echten persönlichen Daten verwenden." : "Het demo-account is gedeeld. Opslaan is daar uitgeschakeld; gebruik geen echte persoonsgegevens."}</p>}
          <button type="button" onClick={saveDraft} disabled={saving || reviewing || snapshotBusy || isDemo} className="min-h-11 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? (de ? "Speichern…" : "Opslaan…") : activeDraft ? (de ? "Änderungen speichern" : "Wijzigingen opslaan") : (de ? "Als Entwurf speichern" : "Als concept opslaan")}</button>
        </div>
        {activeDraft && <div className="space-y-3 rounded-xl border border-line p-4">
          <h3 className="font-semibold">{de ? "Original und Adressen prüfen" : "Origineel en adressen controleren"}</h3>
          <p className="text-sm leading-relaxed text-mute">{de ? "Speichern Sie beide Adressen und sehen Sie sich alle Seiten an. Diese Prüfung ist noch keine Druckfreigabe und löst keine Bestellung aus." : "Sla beide adressen op en bekijk alle pagina’s. Deze controle is nog geen drukakkoord en start geen bestelling."}</p>
          <p className="text-sm text-mute">{de ? `Geprüfte Seiten: ${viewed.pages.length} / ${viewed.total || "–"}` : `Bekeken pagina’s: ${viewed.pages.length} / ${viewed.total || "–"}`}</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={acknowledged} disabled={!addressesSaved || !allPagesViewed || reviewing || snapshotBusy} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-1" /><span>{de ? "Ich habe alle Seiten des Originals sowie Absender und Empfänger geprüft." : "Ik heb alle pagina’s van het origineel en de verzender en ontvanger gecontroleerd."}</span></label>
          <button type="button" onClick={reviewSource} disabled={!addressesSaved || !allPagesViewed || !acknowledged || reviewing || saving || snapshotBusy} className="min-h-11 rounded-full bg-graphite px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{reviewing ? (de ? "Wird gespeichert…" : "Opslaan…") : (de ? "Prüfung speichern" : "Controle opslaan")}</button>
          {activeDraft.reviewed && addressesSaved && <p role="status" className="text-sm text-mint-deep">{de ? "Original und Adressen geprüft; keine Druckfreigabe." : "Origineel en adressen gecontroleerd; geen drukakkoord."}</p>}
        </div>}
        {activeDraft && file && <SourceSnapshots key={activeDraft.id} draftId={activeDraft.id} revision={activeDraft.revision} file={file} reviewed={activeDraft.reviewed} addressesSaved={addressesSaved} busy={busy || saving || reviewing || Boolean(opening)} de={de} onPendingChange={setSnapshotBusy} />}
        <p className="rounded-xl bg-brand-50 p-4 text-sm leading-relaxed text-brand-900">{de ? "Der erkannte Text ist keine fertige Druckvorlage. Layout, Bilder und Unterschriften können fehlen. Prüfen Sie immer die Originaldatei." : "De herkende tekst is geen definitieve drukproef. Opmaak, afbeeldingen en handtekeningen kunnen ontbreken. Controleer altijd het originele bestand."}</p>
      </section>}
      <section className="space-y-3 rounded-2xl border border-line bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold">{de ? "Gespeicherte Entwürfe" : "Opgeslagen concepten"}</h2>
        {drafts.isLoading ? <p className="text-sm text-mute">{de ? "Wird geladen…" : "Laden…"}</p> : drafts.status === "error" ? <p role="alert" className="text-sm text-rose-700">{de ? "Entwürfe konnten nicht geladen werden." : "Concepten konden niet worden geladen."}</p> : drafts.items.length === 0 ? <p className="text-sm text-mute">{de ? "Keine gespeicherten Entwürfe." : "Geen opgeslagen concepten."}</p> : <ul className="space-y-3">{drafts.items.map((draft) => <li key={draft.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="min-w-0 break-all text-sm">{draft.filename} · {draft.pageCount} {de ? "Seite(n)" : "pagina('s)"}</span>
          <span className="flex flex-wrap gap-3 text-sm font-semibold"><button type="button" disabled={Boolean(opening) || busy || saving || reviewing || snapshotBusy} onClick={() => openDraft(draft)} className="text-accent underline disabled:opacity-50">{opening === draft.id ? (de ? "Öffnen…" : "Openen…") : (de ? "Öffnen" : "Openen")}</button><button type="button" onClick={() => downloadDraft(draft.id)} className="text-accent underline">{de ? "Herunterladen" : "Downloaden"}</button><button type="button" disabled={reviewing || saving || Boolean(opening) || busy || snapshotBusy} onClick={() => setPendingDelete(draft)} className="text-rose-700 underline disabled:opacity-50">{de ? "Löschen" : "Verwijderen"}</button></span>
        </li>)}</ul>}
        {draftError && <p role="alert" className="text-sm text-rose-700">{draftError}</p>}
        {draftMessage && <p role="status" className="text-sm text-mint-deep">{draftMessage}</p>}
      </section>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PickupNotice />
          <Link href="/voertuigen" className="text-xs font-semibold text-accent hover:underline">
            {de ? "RDW-Fahrzeugdaten öffnen →" : "RDW-voertuiggegevens openen →"}
          </Link>
        </div>
        <WhyCheaperCard compact />
      </div>
      <Link href="/mijn-post" className="inline-block text-sm font-semibold text-accent underline">{de ? "Zurück zu Meine Post" : "Terug naar Mijn Post"}</Link>
      <Modal
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={de ? "PDF löschen?" : "PDF verwijderen?"}
        description={de ? `„${pendingDelete?.filename ?? ""}“ wird dauerhaft gelöscht, einschließlich der Prüfversionen.` : `‘${pendingDelete?.filename ?? ""}’ wordt definitief verwijderd, inclusief de controleversies.`}
        size="sm"
        footer={<>
          <Button variant="outline" onClick={() => setPendingDelete(null)}>{t("common.cancel")}</Button>
          <Button variant="danger" onClick={() => { if (pendingDelete) void deleteDraft(pendingDelete.id); }}>{t("common.delete")}</Button>
        </>}
      />
    </div>
  );
}
