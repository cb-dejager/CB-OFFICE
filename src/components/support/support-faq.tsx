"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useI18n } from "@/i18n/provider";

const ARTICLES = [
  {
    id: "delivery",
    cat: { de: "Lieferung", nl: "Levering" },
    q: {
      de: "Warum ist der Versand nach Deutschland günstiger als über PostNL?",
      nl: "Waarom is versturen naar Duitsland goedkoper dan via PostNL?",
    },
    a: {
      de: "Wir holen Briefe täglich in Deutschland ab und versenden sie per Deutsche Post / DHL im Inland. Deshalb entfällt das teure internationale Porto.",
      nl: "We halen brieven dagelijks lokaal in Duitsland op en versturen ze binnenlands via Deutsche Post / DHL. Zo betaal je geen duur internationaal PostNL-tarief.",
    },
  },
  {
    id: "pdf",
    cat: { de: "PDF-Upload", nl: "PDF-upload" },
    q: {
      de: "Welche Dateien kann ich hochladen?",
      nl: "Welke bestanden kan ik uploaden?",
    },
    a: {
      de: "In der MVP-Stufe unterstützen wir PDF-Dateien (A4). Du prüfst jede Seite im Probedruck inklusive DIN-5008-Fenster und Falzmarken, bevor du bezahlst.",
      nl: "In de MVP ondersteunen we PDF-bestanden (A4). Je controleert elke pagina inclusief DIN 5008-venster en vouwlijnen voordat je betaalt.",
    },
  },
  {
    id: "payment",
    cat: { de: "Zahlung", nl: "Betaling" },
    q: {
      de: "Welche Zahlungsarten sind aktiv?",
      nl: "Welke betaalmethoden zijn actief?",
    },
    a: {
      de: "Aktuell sind Stripe-Kartenzahlung und iDEAL aktiv. Weitere Methoden (SEPA, Klarna) erscheinen erst, sobald sie live freigeschaltet sind.",
      nl: "Momenteel zijn Stripe-kaartbetaling en iDEAL actief. Andere methoden (SEPA, Klarna) tonen we pas na live-activatie.",
    },
  },
  {
    id: "return",
    cat: { de: "Widerruf", nl: "Herroeping" },
    q: {
      de: "Kann ich eine Bestellung widerrufen?",
      nl: "Kan ik een bestelling herroepen?",
    },
    a: {
      de: "Ja, solange der Brief noch nicht gedruckt oder versandt wurde. Nutze dafür das digitale Formular unter /widerrufsrecht.",
      nl: "Ja, zolang de brief nog niet is geprint of verzonden. Gebruik hiervoor het digitale formulier op /widerrufsrecht.",
    },
  },
  {
    id: "invoice",
    cat: { de: "Rechnung", nl: "Factuur" },
    q: {
      de: "Erhalte ich eine Rechnung bzw. Bestellbestätigung?",
      nl: "Krijg ik een factuur of orderbevestiging?",
    },
    a: {
      de: "Nach jeder Zahlung erhältst du eine Bestellbestätigung per E-Mail mit ausgewiesener MwSt. sowie Zugriff auf den Status in deinem Konto.",
      nl: "Na elke betaling ontvang je een orderbevestiging per e-mail incl. btw-specificatie en statusoverzicht in je account.",
    },
  },
  {
    id: "account",
    cat: { de: "Konto & RDW", nl: "Account & RDW" },
    q: {
      de: "Wie funktionieren APK-Erinnerungen im RDW-Modul?",
      nl: "Hoe werken APK-herinneringen in de RDW-module?",
    },
    a: {
      de: "Im Bereich Fahrzeuge (/voertuigen) fragst du dein Kennzeichen ab, speicherst das Fahrzeug und legst mit einem Klick eine APK-Erinnerung in deiner Agenda an.",
      nl: "Onder Voertuigen (/voertuigen) zoek je je kenteken op, sla je het voertuig op en zet je met één klik een APK-herinnering in je agenda.",
    },
  },
] as const;

export function SupportFaq() {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = ARTICLES.filter((item) => {
    if (!needle) return true;
    const lang = isDe ? "de" : "nl";
    return `${item.cat[lang]} ${item.q[lang]} ${item.a[lang]}`.toLowerCase().includes(needle);
  });

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isDe ? "Hilfeartikel durchsuchen…" : "Zoek in helpartikelen…"}
          aria-label={isDe ? "Hilfeartikel durchsuchen" : "Zoek in helpartikelen"}
          className="h-11 w-full rounded-full border border-line-strong bg-white pl-10 pr-4 text-sm text-ink outline-none focus:border-accent"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {filtered.map((item) => {
          const lang = isDe ? "de" : "nl";
          return (
            <details key={item.id} className="group rounded-2xl border border-line bg-white p-4">
              <summary className="cursor-pointer list-none space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">{item.cat[lang]}</span>
                <span className="block text-sm font-semibold text-ink">{item.q[lang]}</span>
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-mute">{item.a[lang]}</p>
            </details>
          );
        })}
        {filtered.length === 0 && (
          <p className="text-sm text-mute sm:col-span-2">
            {isDe ? "Keine Treffer. Nutze gerne das Kontaktformular unten." : "Geen resultaten. Gebruik gerust het contactformulier hieronder."}
          </p>
        )}
      </div>
    </div>
  );
}
