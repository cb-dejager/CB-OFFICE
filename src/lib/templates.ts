export type Template = {
  id: string;
  titleNl: string;
  titleDe: string;
  category: string;
  subjectNl: string;
  subjectDe: string;
  bodyNl: string;
  bodyDe: string;
};

export const TEMPLATES: Template[] = [
  {
    id: 'huur-opzegging',
    titleNl: 'Huur opzeggen',
    titleDe: 'Mietvertrag kündigen',
    category: 'Wonen',
    subjectNl: 'Opzegging huurovereenkomst',
    subjectDe: 'Kündigung des Mietvertrags',
    bodyNl:
      'Geachte verhuurder,\n\nHierbij zeg ik de huurovereenkomst voor [adres] op per [datum]. Graag ontvang ik een bevestiging en een afspraak voor de sleuteloverdracht.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nhiermit kündige ich den Mietvertrag für [Adresse] zum [Datum]. Bitte bestätigen Sie den Erhalt und nennen Sie einen Termin für die Schlüsselübergabe.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'bezwaar-belasting',
    titleNl: 'Bezwaar belasting',
    titleDe: 'Einspruch Steuerbescheid',
    category: 'Belasting',
    subjectNl: 'Bezwaar tegen aanslag',
    subjectDe: 'Einspruch gegen Steuerbescheid',
    bodyNl:
      'Geachte belastingdienst,\n\nHierbij maak ik bezwaar tegen de aanslag met nummer [nummer] d.d. [datum]. Ik verzoek u de aanslag te herzien.\n\nHoogachtend,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nhiermit lege ich Einspruch gegen den Bescheid Nr. [Nummer] vom [Datum] ein. Ich bitte um Überprüfung.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'ingebrekestelling',
    titleNl: 'Ingebrekestelling',
    titleDe: 'Zahlungserinnerung',
    category: 'Factuur',
    subjectNl: 'Ingebrekestelling factuur [nummer]',
    subjectDe: 'Zahlungserinnerung Rechnung [Nummer]',
    bodyNl:
      'Geachte [naam],\n\nDe factuur [nummer] van [bedrag] is nog niet betaald. Ik verzoek u binnen 14 dagen te betalen.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\ndie Rechnung [Nummer] über [Betrag] ist noch nicht beglichen. Bitte zahlen Sie innerhalb von 14 Tagen.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'sollicitatie',
    titleNl: 'Sollicitatiebrief',
    titleDe: 'Bewerbungsschreiben',
    category: 'Werk',
    subjectNl: 'Sollicitatie [functie]',
    subjectDe: 'Bewerbung für [Position]',
    bodyNl:
      'Geachte [naam],\n\nMet veel interesse heb ik uw vacature voor [functie] gezien. Graag maak ik kennis in een gesprek.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nmit großem Interesse habe ich Ihre Stellenanzeige für [Position] gelesen. Gerne lerne ich Sie in einem Gespräch kennen.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'klacht',
    titleNl: 'Klacht / geschil',
    titleDe: 'Beschwerde',
    category: 'Consument',
    subjectNl: 'Klacht over [product]',
    subjectDe: 'Beschwerde zu [Produkt]',
    bodyNl:
      'Geachte klantenservice,\n\nIk schrijf over [probleem]. Ik verzoek u om een passende oplossing binnen 14 dagen.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nich schreibe Ihnen wegen [Problem]. Bitte finden Sie innerhalb von 14 Tagen eine Lösung.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'adreswijziging',
    titleNl: 'Adreswijziging',
    titleDe: 'Adressänderung',
    category: 'Algemeen',
    subjectNl: 'Wijziging adresgegevens',
    subjectDe: 'Änderung der Adresse',
    bodyNl:
      'Geachte [instantie],\n\nPer [datum] ben ik verhuisd naar [nieuw adres]. Graag uw gegevens bijwerken.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nzum [Datum] bin ich nach [neue Adresse] umgezogen. Bitte aktualisieren Sie Ihre Daten.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'mieterselbstauskunft',
    titleNl: 'Mieterselbstauskunft',
    titleDe: 'Mieterselbstauskunft',
    category: 'Formulier',
    subjectNl: 'Zelfinformatie huurder',
    subjectDe: 'Mieterselbstauskunft',
    bodyNl:
      'Hierbij verklaar ik de gegevens naar waarheid te hebben ingevuld.\n\nNaam: [naam]\nGeboortedatum: [geboortedatum]\nIBAN: [iban]',
    bodyDe:
      'Hiermit erkläre ich, die Angaben wahrheitsgemäß gemacht zu haben.\n\nName: [Name]\nGeburtsdatum: [Geburtsdatum]\nIBAN: [IBAN]',
  },
  {
    id: 'kfz-schaden',
    titleNl: 'Kfz-Schadenmeldung',
    titleDe: 'Kfz-Schadenmeldung',
    category: 'Formulier',
    subjectNl: 'Schademelding voertuig',
    subjectDe: 'Kfz-Schadenmeldung',
    bodyNl: 'Datum: [datum]\nKenteken: [kenteken]\nBeschrijving: [beschrijving]',
    bodyDe: 'Datum: [Datum]\nKennzeichen: [Kennzeichen]\nBeschreibung: [Beschreibung]',
  },
  {
    id: 'sepa',
    titleNl: 'SEPA-mandaat',
    titleDe: 'SEPA-Lastschriftmandat',
    category: 'Formulier',
    subjectNl: 'Machtiging SEPA-incasso',
    subjectDe: 'SEPA-Lastschriftmandat',
    bodyNl: 'Hierbij machtig ik u om bedragen van mijn rekening te incasseren.\n\nIBAN: [iban]\nNaam: [naam]',
    bodyDe: 'Hiermit ermächtige ich Sie, Beträge von meinem Konto einzuziehen.\n\nIBAN: [IBAN]\nName: [Name]',
  },
  {
    id: 'huurdersverklaring',
    titleNl: 'Huurdersverklaring',
    titleDe: 'Mietererklärung',
    category: 'Formulier',
    subjectNl: 'Verklaring huurder',
    subjectDe: 'Mietererklärung',
    bodyNl: 'Ik verklaar dat het gehuurde in goede staat wordt opgeleverd.\n\n[naam], [datum]',
    bodyDe: 'Ich erkläre, dass die Mietsache in gutem Zustand übergeben wird.\n\n[Name], [Datum]',
  },
  {
    id: 'aanmaning',
    titleNl: 'Aanmaning betaling',
    titleDe: 'Mahnung',
    category: 'Factuur',
    subjectNl: 'Aanmaning factuur [nummer]',
    subjectDe: 'Mahnung Rechnung [Nummer]',
    bodyNl:
      'Geachte [naam],\n\nDit is een vriendelijke herinnering voor de openstaande factuur [nummer].\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\ndies ist eine freundliche Erinnerung an die offene Rechnung [Nummer].\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'bevestiging',
    titleNl: 'Bevestiging / akkoord',
    titleDe: 'Bestätigung',
    category: 'Algemeen',
    subjectNl: 'Bevestiging',
    subjectDe: 'Bestätigung',
    bodyNl:
      'Geachte [naam],\n\nHierbij bevestig ik [afspraak / betaling]. Dank voor uw reactie.\n\nMet vriendelijke groet,\n[naam]',
    bodyDe:
      'Sehr geehrte Damen und Herren,\n\nhiermit bestätige ich [Vereinbarung / Zahlung]. Vielen Dank für Ihre Rückmeldung.\n\nMit freundlichen Grüßen\n[Name]',
  },
  {
    id: 'uitstel',
    category: 'Algemeen',
    titleNl: 'Uitstel aanvragen',
    titleDe: 'Fristverlängerung beantragen',
    subjectNl: 'Verzoek om uitstel · [kenmerk]',
    subjectDe: 'Bitte um Fristverlängerung · [Aktenzeichen]',
    bodyNl: `Geachte heer, mevrouw,\n\nNaar aanleiding van uw brief met kenmerk [kenmerk] vraag ik u om uitstel tot [datum]. Ik heb meer tijd nodig om de gevraagde informatie te verzamelen.\n\nWilt u mij schriftelijk laten weten of u met dit verzoek instemt?\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nzu Ihrem Schreiben mit dem Aktenzeichen [Aktenzeichen] bitte ich um eine Fristverlängerung bis zum [Datum]. Ich benötige mehr Zeit, um die angeforderten Unterlagen zusammenzustellen.\n\nBitte teilen Sie mir schriftlich mit, ob Sie meiner Bitte entsprechen können.\n\nMit freundlichen Grüßen\n[Name]`,
  },
  {
    id: 'zorgkosten',
    category: 'Zorg',
    titleNl: 'Zorgkosten declareren',
    titleDe: 'Kostenerstattung beantragen',
    subjectNl: 'Verzoek om vergoeding van zorgkosten',
    subjectDe: 'Antrag auf Erstattung von Behandlungskosten',
    bodyNl: `Geachte heer, mevrouw,\n\nIk ben bij u verzekerd onder nummer [verzekeringsnummer]. Op [datum] heb ik zorg ontvangen in [plaats]. De kosten bedroegen [bedrag].\n\nGraag ontvang ik informatie over de vergoeding en de manier waarop ik mijn bewijsstukken kan aanleveren.\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nmeine Versicherungsnummer lautet [Versicherungsnummer]. Am [Datum] wurde ich in [Ort] behandelt. Die Kosten betrugen [Betrag].\n\nBitte informieren Sie mich über die Erstattung und darüber, wie ich Ihnen die Belege zukommen lassen kann.\n\nMit freundlichen Grüßen\n[Name]`,
  },
  {
    id: 'loonstrook',
    category: 'Werk',
    titleNl: 'Loonstrook opvragen',
    titleDe: 'Gehaltsabrechnung anfordern',
    subjectNl: 'Kopie loonstrook [periode]',
    subjectDe: 'Kopie meiner Gehaltsabrechnung für [Zeitraum]',
    bodyNl: `Geachte heer, mevrouw,\n\nVoor mijn administratie ontvang ik graag een kopie van mijn loonstrook over [periode]. Mijn personeelsnummer is [personeelsnummer].\n\nAlvast bedankt voor uw hulp.\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nfür meine Unterlagen benötige ich eine Kopie meiner Gehaltsabrechnung für [Zeitraum]. Meine Personalnummer lautet [Personalnummer].\n\nVielen Dank für Ihre Unterstützung.\n\nMit freundlichen Grüßen\n[Name]`,
  },
  {
    id: 'inschrijving',
    category: 'Wonen',
    titleNl: 'Bewijs van inschrijving',
    titleDe: 'Meldebescheinigung anfragen',
    subjectNl: 'Bewijs van inschrijving opvragen',
    subjectDe: 'Anfrage zu einer Meldebescheinigung',
    bodyNl: `Geachte heer, mevrouw,\n\nVoor [doel] heb ik een bewijs van inschrijving nodig. Mijn huidige woonadres is [adres].\n\nKunt u mij laten weten hoe ik dit bewijs kan aanvragen, welke documenten nodig zijn en wat de kosten zijn?\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nfür [Zweck] benötige ich eine Meldebescheinigung. Meine aktuelle Wohnanschrift lautet [Adresse].\n\nBitte teilen Sie mir mit, wie ich die Bescheinigung beantragen kann, welche Unterlagen nötig sind und welche Kosten entstehen.\n\nMit freundlichen Grüßen\n[Name]`,
  },
  {
    id: 'verzekering',
    category: 'Consument',
    titleNl: 'Verzekering opzeggen',
    titleDe: 'Versicherung kündigen',
    subjectNl: 'Opzegging verzekering [polisnummer]',
    subjectDe: 'Kündigung der Versicherung [Policennummer]',
    bodyNl: `Geachte heer, mevrouw,\n\nHierbij zeg ik mijn verzekering met polisnummer [polisnummer] op tegen de eerst mogelijke datum.\n\nWilt u mij de opzegging en de einddatum schriftelijk bevestigen?\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nhiermit kündige ich meine Versicherung mit der Policennummer [Policennummer] zum nächstmöglichen Zeitpunkt.\n\nBitte bestätigen Sie mir die Kündigung und das Vertragsende schriftlich.\n\nMit freundlichen Grüßen\n[Name]`,
  },
  {
    id: 'werkgeversverklaring',
    category: 'Werk',
    titleNl: 'Werkgeversverklaring aanvragen',
    titleDe: 'Arbeitsbescheinigung anfragen',
    subjectNl: 'Verzoek om een werkgeversverklaring',
    subjectDe: 'Bitte um eine Arbeitgeberbescheinigung',
    bodyNl: `Geachte heer, mevrouw,\n\nGraag ontvang ik voor [doel] een verklaring van mijn dienstverband bij [werkgever].\n\nWilt u in de verklaring mijn functie, de ingangsdatum van mijn dienstverband en mijn contracturen vermelden?\n\nMet vriendelijke groet,\n[naam]`,
    bodyDe: `Sehr geehrte Damen und Herren,\n\nfür [Zweck] benötige ich eine Bescheinigung über mein Arbeitsverhältnis bei [Arbeitgeber].\n\nBitte geben Sie darin meine Tätigkeit, den Beginn des Arbeitsverhältnisses und meine vertragliche Arbeitszeit an.\n\nMit freundlichen Grüßen\n[Name]`,
  },
];
