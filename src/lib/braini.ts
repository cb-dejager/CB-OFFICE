import { euros, priceCents } from './post';

export type BrainiTopic =
  | 'start'
  | 'scan'
  | 'write'
  | 'template'
  | 'price'
  | 'tracking'
  | 'delivery'
  | 'privacy'
  | 'contact'
  | 'account'
  | 'sign'
  | 'legal'
  | 'pdf'
  | 'thanks'
  | 'unknown';

// Like the CB-OFFICE portal helper, the help chat uses fixed product facts, not guesses about a case.
// It has no account data, document or network access. AI writing is an explicit hand-off to the studio.
export function helpTopic(message: string): BrainiTopic {
  const q = message.toLowerCase().trim().normalize('NFKD').replace(/\p{M}/gu, '');
  if (
    /wettelijk|juridisch|advoca|gesetz|rechtlich|anwalt|bezwaartermijn|frist|garande|garantie|kans op/.test(q)
  )
    return 'legal';
  if (/^(schrijf|maak|stel|vertaal|schreib|verfasse|erstelle|formuliere)\b/.test(q)) return 'write';
  if (
    /klantenservice|medewerker|mens|klacht|support|contact|kontakt|telefon|whatsapp|bellen|spreken|service|anruf|berater|nummer van/.test(
      q,
    )
  )
    return 'contact';
  if (/prijs|prijz|kost|tarie|port[o]|hoeveel|preis|bezahl|betaling|abonnement|gratis|gebuhr/.test(q))
    return 'price';
  if (/bewaar|opslag|waar.*gegevens|veilig|privacy|avg\b|dsgvo|daten|sicher|opslaan|speicher/.test(q))
    return 'privacy';
  if (/inlog|\blog|registr|passkey|wachtwoord|konto|passwort|anmeld|account/.test(q)) return 'account';
  if (
    /volg|tracking|track|trace|zending|pakket|status|bestelling|waar.*(brief|post)|verfolg|bestellung|sendungsnummer|wo.*(brief|post)/.test(
      q,
    )
  )
    return 'tracking';
  if (/scan|camera|kamera|pagina|mehrere|foto|upload|ocr|afbeelding|hochladen|iphone/.test(q)) return 'scan';
  if (
    /postnl|deutsche post|bezorg|verstu|verzend|verstuur|postzegel|aangetekend|einschreiben|versand|liefer|abschick|zustell|verschick/.test(
      q,
    )
  )
    return 'delivery';
  if (/onderteken|handtekening|signatuur|signier|unterschr/.test(q)) return 'sign';
  if (/sjablo|modelbrief|voorbeelden|vorlage|muster|formul/.test(q)) return 'template';
  if (/pdf|print|download|druk|drucken/.test(q)) return 'pdf';
  if (
    /schrij|antwoord|opstel|brief|maak|schreib|antwort|schreibe|helpen met|vertaal|ubersetz|\b(ai|ki)\b/.test(
      q,
    )
  )
    return 'write';
  if (/bedankt|dank|thx|super|prima|danke/.test(q)) return 'thanks';
  if (/^hallo|^hoi|^hey|^hi\b|\bhulp\b|^help|^hulp|hilfe|wat kan|wie ben|braini|was kannst/.test(q))
    return 'start';
  return 'unknown';
}

export function helpReply(topic: BrainiTopic, de: boolean, ai: boolean) {
  const t = (nl: string, german: string) => (de ? german : nl);
  const standard = euros(priceCents.standard, de);
  const registered = euros(priceCents.registered, de);
  const texts: Record<BrainiTopic, string> = {
    start: t(
      'Hoi, ik ben Braini! Ik help je met je post in Nederland en Duitsland. Waar wil je mee beginnen?',
      'Hallo, ich bin Braini! Ich helfe dir mit deiner Post in Deutschland und den Niederlanden. Womit möchtest du anfangen?',
    ),
    scan: t(
      'Leg je brief op een donkere ondergrond en houd je telefoon stil. Je scant tot 10 pagina’s en kunt foto’s en pdf’s combineren. Kies daarna ‘Pdf downloaden’ of ‘Tekst herkennen’ om te antwoorden.',
      'Lege den Brief auf einen dunklen Untergrund und halte das Handy ruhig. Du kannst bis zu 10 Seiten scannen oder Fotos und PDFs kombinieren. Wähle dann „PDF herunterladen“ oder „Text erkennen“, um zu antworten.',
    ),
    write: ai
      ? t(
          'Vertel me kort wat er in je brief moet staan. Daarna kun je kiezen voor een AI-concept of de opdracht bewerken in de Briefstudio.',
          'Beschreibe kurz den Inhalt deines Briefs. Danach kannst du einen KI-Entwurf erstellen oder deine Anweisung im Briefstudio bearbeiten.',
        )
      : t(
          'Je kunt in de Briefstudio een voorbeeld maken, een sjabloon kiezen of zelf schrijven. Typ gerust je schrijfopdracht. In de voorbeeldmodus blijft die in je browser.',
          'Du kannst im Briefstudio ein Beispiel erstellen, eine Vorlage wählen oder selbst schreiben. Gib gerne deine Anweisung ein. Im Beispielmodus bleibt sie im Browser.',
        ),
    template: t(
      'In de bibliotheek vind je Nederlandse en Duitse voorbeelden voor o.a. huur, werk, belastingen en opzeggingen. Vervang de tekst tussen blokhaken door je eigen gegevens.',
      'In der Bibliothek findest du deutsche und niederländische Vorlagen zu Miete, Arbeit, Steuern und Kündigungen. Ersetze die Angaben in eckigen Klammern.',
    ),
    price: t(
      `Een pdf downloaden is gratis. Standaardpost kost ${standard} per brief en aangetekende post ${registered}, inclusief printen, envelop en porto. De eerste twee pagina’s zitten in de prijs; elke pagina daarna kost € 0,25 extra. Zonder abonnement.`,
      `Der PDF-Download ist kostenlos. Ein Standardbrief kostet ${standard}, ein Einschreiben ${registered}, inklusive Druck, Umschlag und Porto. Die ersten zwei Seiten sind inklusive, jede weitere Seite kostet 0,25 € zusätzlich. Kein Abo.`,
    ),
    tracking: t(
      'Voor aangetekende post staat de verzendcode bij je bestelling zodra je brief is afgegeven. Standaardpost heeft geen track & trace. Ik kan je privédossiers hier niet inzien.',
      'Für Einschreiben findest du die Sendungsnummer nach der Übergabe bei deiner Bestellung. Standardbriefe haben keine Sendungsverfolgung. Ich habe hier keinen Zugriff auf deine privaten Daten.',
    ),
    delivery: t(
      'Na betaling printen we je brief en geven die af bij PostNL voor Nederland of Deutsche Post voor Duitsland. De vervoerder bepaalt de bezorgdatum. Een testbestelling gaat niet op de post.',
      'Nach der Zahlung drucken wir deinen Brief und übergeben ihn der Deutschen Post für Deutschland oder PostNL für die Niederlande. Der Zusteller bestimmt den Zustelltermin. Testbestellungen werden nicht verschickt.',
    ),
    account: t(
      'Kies ‘Inloggen met passkey’ en bevestig op je apparaat. Nog geen passkey? Kies ‘Nieuw account’. Onder Mijn gegevens kun je een tweede passkey toevoegen.',
      'Wähle „Mit Passkey anmelden“ und bestätige auf deinem Gerät. Noch kein Passkey? Wähle „Neues Konto“. Unter Meine Daten kannst du einen zweiten Passkey hinzufügen.',
    ),
    privacy: t(
      'De scanner en deze hulpchat werken in je browser. In je eigen werkruimte worden concepten opgeslagen. Alleen als je zelf een AI-concept maakt, worden de opdracht, afzendernaam en gekozen tekst gedeeld met OpenAI.',
      'Der Scanner und dieser Hilfechat laufen im Browser. Im eigenen Konto werden Entwürfe gespeichert. Nur bei einem KI-Entwurf werden Anweisung, Absendername und gewählter Text an OpenAI übermittelt.',
    ),
    pdf: t(
      'In de scanner kun je meerdere pagina’s als één pdf downloaden. In de Briefstudio kies je bij je brief voor de pdf-download. Daarvoor is geen account nodig.',
      'Im Scanner kannst du mehrere Seiten als eine PDF herunterladen. Im Briefstudio kannst du den PDF-Download für deinen Brief wählen. Dafür brauchst du kein Konto.',
    ),
    sign: t(
      'Kies in de Briefstudio ‘Ondertekenen’. Teken met je vinger of muis, of typ je naam. Dit is geen gekwalificeerde elektronische handtekening.',
      'Wähle im Briefstudio „Unterschreiben“. Zeichne mit Finger oder Maus oder gib deinen Namen ein. Dies ist keine qualifizierte elektronische Signatur.',
    ),
    contact: t(
      'Via CollaBrains Support kun je een medewerker bereiken. Je kiest zelf wat je daar deelt. Deze chat wordt niet meegestuurd.',
      'Über den CollaBrains-Support erreichst du unser Team. Du entscheidest, was du dort teilst. Dieser Chat wird nicht mitgeschickt.',
    ),
    legal: t(
      'Ik geef geen juridisch advies en bereken geen wettelijke termijnen. Controleer het originele document en vraag zo nodig direct hulp aan een deskundige.',
      'Ich gebe keine Rechtsberatung und berechne keine gesetzlichen Fristen. Prüfe das Original und suche bei Bedarf direkt fachkundigen Rat.',
    ),
    thanks: t(
      'Graag gedaan! Kan ik je nog ergens mee helpen?',
      'Sehr gerne! Kann ich dir sonst noch helfen?',
    ),
    unknown: t(
      'Dat weet ik niet zeker. Ik kan je helpen met scannen, een brief maken, tarieven, verzending en inloggen. Of leg je vraag voor aan een medewerker.',
      'Das weiß ich nicht sicher. Ich helfe beim Scannen, Schreiben, bei Preisen, Versand und Anmeldung. Du kannst auch unser Team fragen.',
    ),
  };
  return texts[topic];
}
