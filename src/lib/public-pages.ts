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
      'Scan tot tien pagina’s naar één pdf, draai en bijsnijd ze en laat de tekst herkennen — gratis, in je eigen browser. Met Office Premium herkennen wij de tekst op onze server en bewaar je scans in je archief.',
    ],
    de: [
      'Dokumente als PDF scannen',
      'Scanne bis zu zehn Seiten zu einer PDF, drehe und schneide sie zu und lasse den Text erkennen — kostenlos, in deinem Browser. Mit Office Premium erkennen wir den Text auf unserem Server und speicherst du Scans in deinem Archiv.',
    ],
  },
  '/prijzen': {
    nl: [
      'Office Premium: tekstherkenning op onze server, archief en inbox',
      'De scanner is gratis: tien pagina’s, draaien, bijsnijden en tekst in je browser. Premium voegt tekstherkenning op onze server, het persoonlijke archief, je eigen inbox en onbeperkt pdf’s ondertekenen toe.',
    ],
    de: [
      'Office Premium: Texterkennung auf unserem Server, Archiv und Postfach',
      'Der Scanner ist kostenlos: zehn Seiten, drehen, zuschneiden und Text im Browser. Premium ergänzt Texterkennung auf unserem Server, das persönliche Archiv, dein eigenes Postfach und unbegrenztes PDF-Unterzeichnen.',
    ],
  },
  '/pdf-ondertekenen': {
    nl: [
      'PDF ondertekenen — gratis handtekening zetten',
      'Zet je handtekening op een pdf en download het bestand direct. Drie keer gratis, zonder account: je pdf blijft in je eigen browser. Daarna een tegoed of Office Premium.',
    ],
    de: [
      'PDF unterschreiben — Unterschrift kostenlos einfügen',
      'Setze deine Unterschrift auf eine PDF und lade die Datei direkt herunter. Dreimal kostenlos, ohne Konto: deine PDF bleibt in deinem Browser. Danach ein Guthaben oder Office Premium.',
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
      'Privacy, voorwaarden, vervoer en colofon',
      'Hoe CollaBrains Office met je gegevens omgaat, welke voorwaarden gelden voor brieven via PostNL en Deutsche Post, en hoe het herroepingsrecht werkt.',
    ],
    de: [
      'Datenschutz, AGB, Versand und Impressum',
      'Wie CollaBrains Office deine Daten verarbeitet, welche Bedingungen für Briefe mit PostNL und Deutsche Post gelten und wie das Widerrufsrecht funktioniert.',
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
