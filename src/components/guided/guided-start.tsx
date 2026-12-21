"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, ChevronRight, FilePenLine, FileText, LockKeyhole, Mail, Menu, Package, ScanLine, ShieldCheck, Sparkles } from "lucide-react";
import { BottomDock } from "@/components/layout/bottom-dock";
import { BrandMark } from "@/components/layout/marketing-shell";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { Modal } from "@/components/ui/modal";
import { api, getFallbackSessionToken } from "@/lib/api-client";
import { useI18n } from "@/i18n/provider";

type Sheet = "letter" | "form" | "parcel" | "menu" | null;
type Icon = ComponentType<{ className?: string; size?: number; "aria-hidden"?: boolean }>;

function SheetLink({ href, icon: Icon, title, description, hint }: { href: string; icon: Icon; title: string; description: string; hint?: string }) {
  return <Link href={href} className="group flex min-h-20 items-center gap-4 rounded-[1.2rem] border border-line bg-paper p-4 transition hover:border-accent/40 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[.98]">
    <span className="grid size-12 shrink-0 place-items-center rounded-[1rem] bg-white text-accent shadow-sm"><Icon size={21} aria-hidden /></span>
    <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{title}</span><span className="mt-1 block text-sm leading-5 text-mute">{description}</span>{hint && <span className="mt-1.5 inline-block text-xs font-semibold text-accent-deep">{hint}</span>}</span>
    <ChevronRight className="size-5 shrink-0 text-faint transition group-hover:translate-x-1 group-hover:text-accent" aria-hidden />
  </Link>;
}

export function GuidedStart({ initialSignedIn }: { initialSignedIn: boolean }) {
  const { locale } = useI18n();
  const de = locale === "de";
  const reducedMotion = useReducedMotion();
  const [signedIn, setSignedIn] = useState(initialSignedIn);
  const [started, setStarted] = useState(initialSignedIn);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [dimensions, setDimensions] = useState({ length: "", width: "", height: "", weight: "", country: "DE" });
  useEffect(() => {
    if (initialSignedIn || !getFallbackSessionToken()) return;
    const controller = new AbortController();
    api("/api/auth/me", { signal: controller.signal }).then(() => { if (!controller.signal.aborted) { setSignedIn(true); setStarted(true); } }).catch(() => {});
    return () => controller.abort();
  }, [initialSignedIn]);
  const account = (path: string) => signedIn ? path : `/login?next=${encodeURIComponent(path)}`;
  const accountHint = signedIn ? undefined : (de ? "Anmeldung erforderlich" : "Inloggen nodig");
  const close = () => setSheet(null);
  const choices: { key: Exclude<Sheet, "menu" | null>; icon: Icon; title: string; desc: string; tag: string }[] = [
    { key: "letter", icon: Mail, title: de ? "Brief" : "Brief", desc: de ? "Eigenen Brief hochladen oder einen neuen erstellen" : "Eigen brief uploaden of een nieuwe maken", tag: de ? "NL & DE" : "NL & DE" },
    { key: "form", icon: FileText, title: de ? "Formular" : "Formulier", desc: de ? "Ein Papierformular ausfüllen und prüfen" : "Een papieren formulier invullen en controleren", tag: de ? "Auch ohne Konto" : "Ook zonder account" },
    { key: "parcel", icon: Package, title: de ? "Anderes / Paket" : "Anders / Pakket", desc: de ? "Abweichende Maße und Gewicht" : "Afwijkend formaat en gewicht", tag: de ? "Noch nicht verfügbar" : "Nog niet beschikbaar" },
  ];
  return <div className="guided-page">
    <CookieNotice />
    <div className="guided-shell">
      <header className="guided-header">
        <Link href="/" aria-label="CollaBrains PostAI" className="guided-brand"><BrandMark compact inverted showProductTag={false} /><span>PostAI</span></Link>
        <div className="flex items-center gap-2"><LanguageSwitcher className="guided-language" /><Link href="/#prijzen" className="guided-price">{de ? "Preise" : "Tarieven"}</Link><button type="button" aria-label={de ? "Menü öffnen" : "Menu openen"} className="guided-menu" onClick={() => setSheet("menu")}><Menu size={20} aria-hidden /></button></div>
      </header>
      <main className="guided-content" id="main">
        <motion.div initial={reducedMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="guided-inner">
          <div className="guided-intro">
            <span className="guided-orbit"><Image src="/logo/icons/icon-192.png" alt="" width={82} height={82} priority className="guided-logo" /></span>
            {!started ? <>
              <div className="guided-eyebrow"><Sparkles size={13} aria-hidden /> POSTAI BY COLLABRAINS</div>
              <h1>{de ? "Weniger Stress mit Ihrer Post." : "Minder stress van je post."}</h1>
              <p>{de ? "Briefe und Formulare in Ruhe vorbereiten – Schritt für Schritt." : "Brieven en formulieren rustig voorbereiden, stap voor stap."}</p>
              <div className="guided-welcome-actions"><button type="button" className="guided-primary" onClick={() => setStarted(true)}>{de ? "Direkt starten" : "Start direct (zonder account)"}<ArrowRight size={17} aria-hidden /></button><Link href="/login?next=%2Fdashboard" className="guided-secondary"><LockKeyhole size={16} aria-hidden />{de ? "Bei meinem Profil anmelden" : "Inloggen op mijn dossier"}</Link></div>
              <span className="guided-disclaimer">{de ? "Der Formularservice ist ohne Konto verfügbar. Für gespeicherte Entwürfe ist eine Anmeldung nötig." : "De formuliertool is beschikbaar zonder account. Voor opgeslagen concepten is inloggen nodig."}</span>
            </> : <>
              <div className="guided-eyebrow"><Sparkles size={13} aria-hidden /> {de ? "SCHRITT FÜR SCHRITT" : "STAP VOOR STAP"}</div>
              <h1>{de ? "Ich bin für Sie da. Was möchten Sie vorbereiten?" : "Ik sta voor je klaar. Wat wil je voorbereiden?"}</h1>
              <p>{de ? "Wählen Sie, womit Sie beginnen möchten." : "Kies waarmee je wilt beginnen."}</p>
            </>}
          </div>
          {started && <div className="guided-choices">{choices.map(({ key, icon: Icon, title, desc, tag }, index) => <motion.button initial={reducedMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .28, delay: reducedMotion ? 0 : index * .06 }} key={key} type="button" className="guided-choice" onClick={() => setSheet(key)}>
            <span className="guided-choice-icon"><Icon size={22} aria-hidden /></span><span className="guided-choice-copy"><span className="guided-choice-title">{title}</span><span className="guided-choice-desc">{desc}</span><span className="guided-choice-tag">{tag}</span></span><span className="guided-chevron"><ChevronRight size={18} aria-hidden /></span>
          </motion.button>)}</div>}
          <div className="guided-trust"><ShieldCheck size={16} aria-hidden /><span>{de ? "Sie behalten die Kontrolle. Prüfen Sie Ihre Angaben vor dem nächsten Schritt." : "Jij houdt de regie. Controleer je gegevens voor de volgende stap."}</span></div>
          {started && !signedIn && <button type="button" className="guided-back" onClick={() => setStarted(false)}><ArrowLeft size={14} aria-hidden />{de ? "Zurück zum Willkommen" : "Terug naar welkom"}</button>}
        </motion.div>
      </main>
    </div>
    <BottomDock signedIn={signedIn} dark />
    <Modal placement="bottom" open={sheet === "letter"} onClose={close} title={de ? "Wie möchten Sie beginnen?" : "Hoe wil je beginnen?"} description={de ? "Wählen Sie einen Startpunkt für Ihren Brief." : "Kies een startpunt voor je brief."}>
      <div className="space-y-3"><SheetLink href={account("/brief-upload")} icon={ScanLine} title={de ? "Eigenen Brief hochladen" : "Eigen brief uploaden"} description={de ? "PDF prüfen und als vorläufigen Entwurf speichern." : "Je PDF controleren en als voorlopig concept bewaren."} hint={de ? "Bestellen über diese neue Funktion ist noch nicht möglich." : "Bestellen via deze nieuwe functie is nog niet mogelijk."} />
        <SheetLink href={account("/generator?mode=letter")} icon={FilePenLine} title={de ? "Brief erstellen oder beantworten" : "Brief opstellen of beantwoorden"} description={de ? "Mit der bestehenden Schreibhilfe starten." : "Start met de bestaande schrijfhulp."} hint={accountHint} />
        <SheetLink href={account("/sjablonen")} icon={FileText} title={de ? "Vorlage wählen" : "Een sjabloon kiezen"} description={de ? "Vorlagen ansehen und anpassen." : "Bekijk en pas de beschikbare sjablonen aan."} hint={accountHint} /></div>
    </Modal>
    <Modal placement="bottom" open={sheet === "form"} onClose={close} title={de ? "Formular vorbereiten" : "Formulier voorbereiden"} description={de ? "Wählen Sie, wie Sie beginnen möchten." : "Kies hoe je wilt beginnen."}>
      <div className="space-y-3"><SheetLink href="/gratis" icon={ScanLine} title={de ? "Ohne Konto starten" : "Start zonder account"} description={de ? "Formular hochladen, prüfen und die Gratis-Funktionen nutzen." : "Upload en controleer je formulier met de gratis tool."} />
        <SheetLink href={account("/generator?mode=form")} icon={FilePenLine} title={de ? "Mit Profil arbeiten" : "Werken met je profiel"} description={de ? "Den bestehenden Formularassistenten öffnen." : "Open de bestaande formulierassistent."} hint={accountHint} /></div>
    </Modal>
    <Modal placement="bottom" open={sheet === "parcel"} onClose={close} title={de ? "Anderes Format oder Paket" : "Ander formaat of pakket"} description={de ? "Paketversand und automatische Paketpreise sind noch nicht verfügbar." : "Pakketverzending en automatische pakkettarieven zijn nog niet beschikbaar."}>
      <div className="space-y-4"><p className="rounded-2xl bg-brand-50 p-4 text-sm leading-6 text-ink-2">{de ? "Diese Angaben dienen nur zur Orientierung. Es wird kein Tarif berechnet, gespeichert oder eine Bestellung erstellt." : "Deze gegevens zijn alleen ter oriëntatie. Er wordt geen tarief berekend, niets opgeslagen en geen bestelling geplaatst."}</p>
        <div><p className="mb-2 text-sm font-semibold text-ink">{de ? "Beispielwerte – bitte selbst messen" : "Voorbeeldmaten – meet zelf na"}</p><div className="flex flex-wrap gap-2">{[
          { label: de ? "Briefkastenpaket" : "Brievenbuspakje", length: "32", width: "23", height: "3", weight: "500" },
          { label: de ? "A4-Mappe" : "Dikke A4-map", length: "34", width: "25", height: "4", weight: "1000" },
          { label: de ? "Paketkarton" : "Pakketdoos", length: "40", width: "30", height: "20", weight: "2000" },
        ].map(({ label, ...example }) => <button type="button" key={label} onClick={() => setDimensions((old) => ({ ...old, ...example }))} className="min-h-10 rounded-full border border-line bg-white px-3 text-xs font-semibold text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">{label}</button>)}</div></div>
        <div className="grid grid-cols-2 gap-3">{([ ["length", de ? "Länge (cm)" : "Lengte (cm)"], ["width", de ? "Breite (cm)" : "Breedte (cm)"], ["height", de ? "Höhe (cm)" : "Hoogte (cm)"], ["weight", de ? "Gewicht (g)" : "Gewicht (g)"] ] as const).map(([key, label]) => <label key={key} className="space-y-1 text-sm font-semibold text-ink"><span>{label}</span><input type="number" min="0" max="1000000" inputMode="decimal" value={dimensions[key]} onChange={(event) => setDimensions((old) => ({ ...old, [key]: event.target.value }))} className="h-11 w-full rounded-xl border border-line bg-white px-3 outline-none focus:ring-2 focus:ring-accent" /></label>)}
        <label className="col-span-2 space-y-1 text-sm font-semibold text-ink"><span>{de ? "Zielland" : "Land van bestemming"}</span><select value={dimensions.country} onChange={(event) => setDimensions((old) => ({ ...old, country: event.target.value }))} className="h-11 w-full rounded-xl border border-line bg-white px-3"><option value="DE">Deutschland</option><option value="NL">Nederland</option></select></label></div>
        <button type="button" onClick={close} className="guided-sheet-button">{de ? "Verstanden" : "Begrepen"}</button></div>
    </Modal>
    <Modal placement="bottom" open={sheet === "menu"} onClose={close} title="PostAI" description={de ? "Wohin möchten Sie gehen?" : "Waar wil je naartoe?"}>
      <div className="space-y-3"><SheetLink href={account("/mijn-post")} icon={Mail} title={de ? "Meine Post" : "Mijn Post"} description={de ? "Entwürfe und Bestellungen" : "Concepten en bestellingen"} hint={accountHint} /><SheetLink href={account("/dossier")} icon={ShieldCheck} title={de ? "Mein Profil" : "Mijn dossier"} description={de ? "Kontakte, Profile und Verwaltung" : "Contacten, profielen en beheer"} hint={accountHint} /><SheetLink href="/" icon={ArrowRight} title={de ? "Über PostAI" : "Over PostAI"} description={de ? "Informationen und Preise" : "Informatie en tarieven"} /></div>
    </Modal>
  </div>;
}
