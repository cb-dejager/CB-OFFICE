export const publicPages = {
  '/': {
    nl: [
      'Online brieven versturen in Nederland en Duitsland',
      'Schrijf en onderteken een brief online. Scan documenten, kies een sjabloon en laat je brief printen en versturen via PostNL of Deutsche Post.',
    ],
    de: [
      'Briefe online versenden in Deutschland und den Niederlanden',
      'Briefe online schreiben, unterschreiben und versenden. Scanne Dokumente, wähle eine Vorlage und verschicke deinen Brief per Deutsche Post oder PostNL.',
    ],
  },
  '/scanner': {
    nl: [
      'Documenten scannen naar pdf',
      'Scan een pagina gratis naar pdf, of tot tien pagina’s met Office Premium: dan herkennen wij de tekst op onze eigen server en bewaar je scans in je persoonlijke archief.',
    ],
    de: [
      'Dokumente als PDF scannen',
      'Scanne eine Seite kostenlos als PDF oder bis zu zehn Seiten mit Office Premium: dann erkennen wir den Text auf unserem eigenen Server und speicherst du Scans in deinem persönlichen Archiv.',
    ],
  },
  '/prijzen': {
    nl: [
      'Office Premium: volledige scanner en persoonlijke inbox',
      'Eén abonnement voor de volledige documentscanner (tien pagina’s, tekstherkenning op onze server, archief) en je persoonlijke klant-inbox. Zonder abonnement scan je één pagina gratis.',
    ],
    de: [
      'Office Premium: vollständiger Scanner und persönliches Postfach',
      'Ein Abonnement für den vollständigen Dokumentenscanner (zehn Seiten, Texterkennung auf unserem Server, Archiv) und dein persönliches Postfach. Ohne Abonnement scannst du eine Seite kostenlos.',
    ],
  },
  '/gratis': {
    nl: [
      'Gratis brief maken en ondertekenen',
      'Begin met een scan, een blanco brief of een sjabloon. Onderteken je brief in de Briefstudio en download de A4-pdf zonder account.',
    ],
    de: [
      'Brief kostenlos schreiben und unterschreiben',
      'Erstelle aus einem Scan, einem leeren Blatt oder einer Vorlage einen Brief. Unterschreibe ihn und lade die A4-PDF ohne Konto herunter.',
    ],
  },
  '/sjablonen': {
    nl: [
      'Nederlandse en Duitse briefsjablonen',
      'Vind een voorbeeldbrief voor wonen, werk, belastingen of zorg. Vul je sjabloon in het Nederlands of Duits in en maak direct een pdf.',
    ],
    de: [
      'Deutsche und niederländische Briefvorlagen',
      'Finde Musterbriefe für Wohnen, Arbeit, Steuern und Gesundheit. Fülle die Vorlage auf Deutsch oder Niederländisch aus und erstelle eine PDF.',
    ],
  },
  '/pakket': {
    nl: [
      'Post en pakketten volgen',
      'Volg je aangetekende brief of pakket met een verzendcode van de vervoerder of bekijk in je Office-account de status van je bestelling.',
    ],
    de: [
      'Brief- und Paketverfolgung',
      'Verfolge ein Einschreiben oder Paket mit deiner Sendungsnummer oder sieh dir den Status deiner Bestellung im persönlichen Office-Konto an.',
    ],
  },
  '/juridisch': {
    nl: [
      'Privacy, voorwaarden en colofon',
      'Lees hoe CollaBrains Office omgaat met persoonsgegevens, scans, beveiliging, betaling en verzending van brieven in Nederland en Duitsland.',
    ],
    de: [
      'Datenschutz, AGB und Impressum',
      'Informationen zur Verarbeitung personenbezogener Daten, zum Scannen, zu Zahlungen und zum Briefversand mit CollaBrains Office.',
    ],
  },
} as const;

export type PublicPage = keyof typeof publicPages;
export function isPublicPage(path: string): path is PublicPage {
  return Object.prototype.hasOwnProperty.call(publicPages, path);
}
export function publicTitle(path: PublicPage, de: boolean) {
  return `${publicPages[path][de ? 'de' : 'nl'][0]} | CollaBrains Office`;
}
