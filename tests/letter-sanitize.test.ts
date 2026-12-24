import assert from "node:assert/strict";
import { test } from "node:test";
import { briefLooksBroken, extractReferenceFromText, looksLikeAddress, looksLikePageTitle, sanitizeGeneratedLetter } from "../src/lib/letters/sanitize";

const base = {
  ontvanger_naam: "KPN B.V.",
  ontvanger_adresregel_1: "Postbus 30000",
  ontvanger_adresregel_2: "1000 AA Amsterdam",
  referentie: "",
  onderwerp: "",
  brief_inhoud: "",
  samenvatting: "",
};

test("adres wordt herkend en nooit als referentie geaccepteerd", () => {
  assert.equal(looksLikeAddress("N. Robbes Sleedoor nweg 91 9674 JL WINSCHOTEN 9"), true);
  assert.equal(looksLikeAddress("Achterweg 15, 26831 Bunde"), true);
  assert.equal(looksLikeAddress("Klantnummer 12345678"), false);
  assert.equal(looksLikeAddress("2026-089321"), false);
});

test("klantnummer uit Nederlandse documenttekst wordt referentie", () => {
  const text = "Factuur KPN Thuis\nKlantnummer: 78451209\nFactuurbedrag € 47,20";
  assert.equal(extractReferenceFromText(text), "78451209");
});

test("Duitse variant: Aktenzeichen/Kundennummer", () => {
  assert.equal(extractReferenceFromText("Ihr Aktenzeichen: 12-3456/78"), "12-3456/78");
  assert.equal(extractReferenceFromText("Kundennummer K-998877"), "K-998877");
});

test("paginatitel wordt herkend", () => {
  assert.equal(looksLikePageTitle("Factuur KPN Thuis Pagina 2 van 2"), true);
  assert.equal(looksLikePageTitle("Seite 1 von 3"), true);
  assert.equal(looksLikePageTitle("Factuur KPN Thuis"), false);
});

test("waardeloze extractie (gebruikersscenario) wordt volledig gerepareerd", () => {
  const repaired = sanitizeGeneratedLetter({
    letter: {
      ...base,
      referentie: "N. Robbes Sleedoor nweg 91 9674 JL WINSCHOTEN 9",
      onderwerp: "Factuur KPN Thuis Pagina 2 van 2",
      brief_inhoud: "Factuur KPN Thuis Pagina 2 van 2",
    },
    documentText: "Factuur KPN Thuis\nKlantnummer 78451209\nPagina 2 van 2\nGeachte heer De Jager, bijgaand ontvangt u de factuur.",
    locale: "nl",
    senderName: "Julian de Jager",
  });
  assert.equal(repaired.referentie, "78451209");
  assert.ok(!/pagina \d+ van \d+/i.test(repaired.onderwerp), `onderwerp nog paginatitel: ${repaired.onderwerp}`);
  assert.ok(repaired.onderwerp.length >= 6);
  assert.ok(repaired.brief_inhoud.length >= 40, "brief te kort");
  assert.ok(repaired.brief_inhoud.includes("Geachte heer/mevrouw"), "aanhef ontbreekt");
  assert.ok(repaired.brief_inhoud.includes("Julian de Jager"), "afzender ontbreekt");
});

test("adres in referentie zonder herstelbare tekst wordt leeg", () => {
  const repaired = sanitizeGeneratedLetter({
    letter: { ...base, referentie: "Achterweg 15 26831 Bunde", onderwerp: "Betalingsherinnering", brief_inhoud: "Geachte heer/mevrouw, hartelijk dank voor uw brief. Hierbij mijn reactie op de betalingsherinnering." },
    documentText: "",
    locale: "nl",
    senderName: "Julian de Jager",
  });
  assert.equal(repaired.referentie, "");
});

test("gezonde brief blijft ongemoeid", () => {
  const healthy = {
    ...base,
    referentie: "2026-089321",
    onderwerp: "Reactie op factuur december",
    brief_inhoud: "Geachte heer/mevrouw,\n\nHierbij bevestig ik de ontvangst van uw factuur en trek ik de automatisch incasso in.\n\nMet vriendelijke groet,\n\nJulian de Jager",
  };
  const repaired = sanitizeGeneratedLetter({ letter: healthy, documentText: "", locale: "nl", senderName: "Julian de Jager" });
  assert.deepEqual(repaired, healthy);
});

test("briefLooksBroken signaleert korte/dubbele teksten", () => {
  assert.equal(briefLooksBroken("Factuur KPN Thuis Pagina 2 van 2", "Factuur KPN Thuis Pagina 2 van 2"), true);
  assert.equal(briefLooksBroken(" te kort ", "Onderwerp"), true);
  assert.equal(briefLooksBroken("Geachte heer/mevrouw, hierbij mijn inhoudelijke reactie op uw brief van vorige week.", "Onderwerp"), false);
});
