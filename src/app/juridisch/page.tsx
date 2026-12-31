'use client';

import Link from 'next/link';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { useOffice } from '@/components/OfficeProvider';

export default function LegalPage() {
  const { t } = useOffice();
  return (
    <div className="light-site">
      <BrandHeader />
      <main className="mx-auto max-w-3xl px-5 py-12 md:py-20">
        <h1 className="font-display text-4xl">{t('Privacy & voorwaarden', 'Datenschutz & AGB')}</h1>
        {/* Spronglijst: de pagina is lang, en iedereen komt hier voor één sectie. */}
        <nav aria-label={t('Op deze pagina', 'Auf dieser Seite')} className="mt-5 flex flex-wrap gap-2 text-sm">
          {[
            ['privacy', t('Privacy', 'Datenschutz')],
            ['concepten', t('Concepten', 'Entwürfe')],
            ['voorwaarden', t('Voorwaarden', 'Bedingungen')],
            ['vervoer', t('Vervoer', 'Versand')],
            ['herroeping', t('Herroeping', 'Widerruf')],
            ['colofon', t('Colofon', 'Impressum')],
          ].map(([anchor, label]) => (
            <a
              key={anchor}
              href={`#${anchor}`}
              className="rounded-full border border-[#e5e1f2] bg-white/70 px-3 py-1.5 font-semibold text-brand hover:border-brand"
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="cb-card mt-6 space-y-5 p-6 text-[15px] leading-relaxed text-mute md:p-9">
          <h2 id="privacy" className="font-display scroll-mt-24 text-2xl text-ink">
            {t('Privacyverklaring (AVG)', 'Datenschutzerklärung (DSGVO)')}
          </h2>
          <p>
            {t(
              'CollaBrains Office gebruikt je accountgegevens, adressen, brieven, afspraken en bestellingen om je werkruimte en de afhandeling van post mogelijk te maken. We gebruiken noodzakelijke cookies voor het inloggen en de taalkeuze.',
              'CollaBrains Office nutzt Kontodaten, Adressen, Briefe, Termine und Bestellungen für deinen Arbeitsbereich und die Bearbeitung der Post. Notwendige Cookies dienen der Anmeldung und Sprachauswahl.',
            )}
          </p>
          <p>
            {t(
              'De scanner verwerkt camerabeelden, foto’s en pdf’s in je browser: zonder abonnement verlaat niets je apparaat, ook de tekstherkenning niet. Met Office Premium gaan de pagina’s voor de tekstherkenning naar onze eigen server: daar staan ze tijdelijk met een aparte tag, ze verschijnen niet in je archief en ze worden automatisch verwijderd. De tool voor pdf ondertekenen werkt volledig in je browser; je bestand wordt niet geüpload en alleen de teller van je gratis handtekeningen staat op onze server. Alleen als je in de scanner zelf ‘Bewaar in archief’ kiest, blijft het document in je persoonlijke archief staan. Voor een AI-concept worden je instructie, afzendernaam en de gekozen tekst pas op jouw verzoek met OpenAI gedeeld. In de voorbeeldmodus gebruiken we geen externe AI. Braini gebruikt voor de hulpfunctie vaste antwoorden in je browser. De hulpfunctie leest geen documenten en stuurt je chat niet door naar WhatsApp of support.',
              'Der Scanner verarbeitet Kamerabilder, Fotos und PDFs im Browser: ohne Abonnement verlässt nichts dein Gerät, auch die Texterkennung nicht. Mit Office Premium gehen die Seiten zur Texterkennung auf unseren eigenen Server: dort liegen sie kurz mit einem eigenen Tag, erscheinen nicht in deinem Archiv und werden automatisch gelöscht. Das PDF-Unterzeichnen läuft vollständig in deinem Browser; deine Datei wird nicht hochgeladen und nur der Zähler deiner kostenlosen Unterschriften liegt auf unserem Server. Nur wenn du im Scanner selbst „Im Archiv speichern“ wählst, bleibt das Dokument in deinem persönlichen Archiv. Für einen KI-Entwurf werden Anweisungen, Absendername und gewählter Text erst auf deinen Auftrag an OpenAI übermittelt. Der Beispielmodus nutzt keine externe KI. Braini verwendet für die Hilfefunktion feste Antworten im Browser, liest keine Dokumente und leitet den Chat nicht an WhatsApp oder den Support weiter.',
            )}
          </p>
          <h2 id="concepten" className="font-display scroll-mt-24 border-t pt-6 text-2xl text-ink">
            {t('Concepten en handtekeningen', 'Entwürfe und Unterschriften')}
          </h2>
          <p>
            {t(
              'De gratis Briefstudio bewaart je invoer niet op de server, tenzij je zelf kiest voor opslaan in je account. In de persoonlijke werkruimte wordt je brief na het bewerken automatisch opgeslagen. Je kunt maximaal tien eerdere versies zonder handtekening bekijken, herstellen en wissen. Bij het verwijderen van de brief wordt de bijbehorende geschiedenis gewist.',
              'Das Gratis-Tool speichert deine Eingaben nur dann auf dem Server, wenn du sie ausdrücklich in deinem Konto speicherst. Im persönlichen Arbeitsbereich werden Änderungen automatisch gespeichert. Du kannst bis zu zehn frühere Versionen ohne Unterschrift ansehen, wiederherstellen und löschen. Wenn du den Brief löschst, wird sein Verlauf ebenfalls gelöscht.',
            )}
          </p>
          <p>
            {t(
              'Een getekende of getypte handtekening is een afbeelding in je document, geen gekwalificeerde elektronische handtekening. De brief behoudt de datum van ondertekening. Wijzig je de tekst, het adres of de brieftaal, dan moet je opnieuw ondertekenen. Een bestelling behoudt de oorspronkelijke afdrukkopie, ook als je het concept later aanpast of verwijdert. Controleer bij de ontvanger of een kopie wordt geaccepteerd.',
              'Eine gezeichnete oder getippte Unterschrift ist eine grafische Darstellung im Dokument, keine qualifizierte elektronische Signatur. Das Briefdatum bleibt das Datum der Unterschrift. Nach Änderungen an Inhalt, Adresse oder Briefsprache muss erneut unterschrieben werden. Bereits bestellte Druckkopien bleiben unverändert, auch wenn du den Entwurf später änderst oder löschst. Frage den Empfänger, ob eine Kopie akzeptiert wird.',
            )}
          </p>
          <p>
            {t(
              'Je kunt je accountgegevens en documenten exporteren of je account verwijderen via Mijn gegevens. Bij het verwijderen verdwijnt je account met brieven, contacten, inbox, passkeys, Braini-geheugen en je archiefdocumenten. Betaalde en verzonden bestellingen blijven als financiële regel bewaard — ordernummer, bedrag, datum en betaalreferentie, zonder naam, adres of brieftekst — omdat de boekhouding die zeven jaar moet kunnen aantonen. Voor vragen over inzage, correctie of verwijdering kun je contact opnemen via ',
              'Unter „Meine Daten“ kannst du deine Daten exportieren oder dein Konto löschen. Beim Löschen verschwinden Konto, Briefe, Kontakte, Postfach, Passkeys, Braini-Gedächtnis und deine Archivdokumente. Bezahlte und versendete Bestellungen bleiben als Finanzbeleg erhalten — Bestellnummer, Betrag, Datum und Zahlungsreferenz, ohne Name, Adresse oder Brieftext —, weil die Buchhaltung sie sieben Jahre nachweisen muss. Bei Fragen zu Auskunft, Berichtigung oder Löschung erreichst du uns unter ',
            )}
            <a href="mailto:privacy@collabrains.nl" className="text-brand">
              privacy@collabrains.nl
            </a>
            .
          </p>
          <p>
            {t(
              'Bij een betaling via Stripe geven we een bestelreferentie, verzendwijze, vervoerder en het bedrag door. Wij delen je brieftekst, afzender en postadres niet met Stripe. Stripe verwerkt je betaalgegevens op zijn eigen betaalpagina. Na betaling en afgifte ontvang je een melding in Office en, indien ingesteld, een bevestiging per e-mail.',
              'Bei einer Stripe-Zahlung übermitteln wir Referenz, Versandart, Versanddienst und Betrag. Brieftext, Absender und Postanschrift werden nicht an Stripe übermittelt. Stripe verarbeitet die Zahlungsdaten auf seiner Zahlungsseite. Nach Zahlung und Übergabe erhältst du eine Mitteilung in Office und, falls eingerichtet, eine Bestätigung per E-Mail.',
            )}
          </p>
          <p>
            {t(
              'Een lopende bestelling moet zijn afgerond of geannuleerd voordat je je account zelf kunt verwijderen. Voor hulp kun je contact opnemen met support.',
              'Laufende Bestellungen müssen abgeschlossen oder storniert sein, bevor du dein Konto selbst löschen kannst. Wende dich bei Bedarf an den Support.',
            )}
          </p>
          <p>
            {t(
              'Na een echte verzending kun je vrijwillig een score geven. Deze wordt bij de bestelling bewaard en telt alleen mee in het anonieme gemiddelde vanaf drie beoordelingen. Je kunt je score bij de bestelling aanpassen of intrekken. Als je een telefoon- of WhatsApp-link gebruikt, opent de betreffende dienst zonder brief- of chatinhoud.',
              'Nach dem Versand kannst du die Bestellung freiwillig bewerten. Die Bewertung zählt ab drei Bewertungen zum anonymen Durchschnitt. Du kannst sie bei der Bestellung ändern oder zurückziehen. Über Telefon- oder WhatsApp-Links öffnest du den jeweiligen Dienst ohne Brief- oder Chatinhalte.',
            )}
          </p>
          <h2 id="voorwaarden" className="font-display scroll-mt-24 border-t pt-6 text-2xl text-ink">
            {t('Voorwaarden', 'Bedingungen')}
          </h2>
          <p>
            {t(
              'Controleer de inhoud, adressen en termijnen altijd aan de hand van je origineel. Concepten zijn geen juridisch advies. Office berekent geen wettelijke termijnen en geeft geen bezorggarantie.',
              'Prüfe Inhalt, Anschriften und Fristen anhand des Originals. Entwürfe sind keine Rechtsberatung. Office berechnet keine gesetzlichen Fristen und gibt keine Zustellgarantie.',
            )}
          </p>
          <p>
            {t(
              'Drukken, inpakken en afgeven bij PostNL of Deutsche Post zijn aparte stappen. Een download is geen verzendbevestiging. Voor bestellingen die als test zijn aangeduid wordt niets afgeschreven of fysiek verzonden. Bij een echte bestelling begint de verwerking pas na de betaalbevestiging van Stripe.',
              'Drucken, Verpacken und Übergabe an PostNL oder Deutsche Post sind getrennte Schritte. Ein Download ist keine Versandbestätigung. Für als Test gekennzeichnete Bestellungen wird nichts abgebucht oder versendet. Echte Aufträge werden erst nach der Zahlungsbestätigung von Stripe bearbeitet.',
            )}
          </p>
          <Link className="inline-block font-bold text-brand underline" href="/#tarieven">
            {t('Bekijk tarieven', 'Preise ansehen')} →
          </Link>
          <h2 id="vervoer" className="font-display scroll-mt-24 border-t pt-6 text-2xl text-ink">
            {t('Vervoer door PostNL en Deutsche Post', 'Beförderung durch PostNL und Deutsche Post')}
          </h2>
          <p>
            {t(
              'Wij drukken en verpakken je brief en dragen hem over aan de vervoerder die bij je bestemming hoort: PostNL voor Nederland, Deutsche Post voor Duitsland. De vervoerder doet de bezorging en is daarvoor verantwoordelijk volgens zijn eigen voorwaarden. Die voorwaarden gaan dus over het transport zelf — niet over de inhoud van je brief of over onze dienst. De post naar Duitsland wordt bij ons op locatie door Deutsche Post opgehaald, nadat wij hem hebben geprint en geënvelopteerd.',
              'Wir drucken und verpacken deinen Brief und übergeben ihn an den Carrier deines Ziellandes: PostNL für die Niederlande, Deutsche Post für Deutschland. Die Zustellung übernimmt der Carrier und ist dafür nach seinen eigenen Bedingungen verantwortlich. Diese Bedingungen betreffen den Transport selbst – nicht den Inhalt deines Briefs oder unsere Leistung. Die Post nach Deutschland wird bei uns vor Ort von der Deutschen Post abgeholt, nachdem wir sie gedruckt und kuvertiert haben.',
            )}
          </p>
          <ul className="ml-5 list-disc space-y-2">
            <li>
              <a
                className="font-bold text-brand underline"
                href="https://www.postnl.nl/algemene-voorwaarden/"
                target="_blank"
                rel="noreferrer"
              >
                PostNL · {t('algemene voorwaarden', 'Allgemeine Bedingungen')}
              </a>{' '}
              {t(
                '(onder meer voor de Priobrief en de Universele Postdienst)',
                '(u. a. für den Priobrief und den Universaldienst)',
              )}
            </li>
            <li>
              <a
                className="font-bold text-brand underline"
                href="https://www.deutschepost.de/de/a/agb.html"
                target="_blank"
                rel="noreferrer"
              >
                Deutsche Post · AGB {t('Brief National en Internationaal', 'Brief National und International')}
              </a>{' '}
              {t('(inclusief de regels voor Einschreiben)', '(inklusive der Regeln für Einschreiben)')}
            </li>
            <li>
              <a
                className="font-bold text-brand underline"
                href="https://www.dhl.de/de/privatkunden/information/agb.html"
                target="_blank"
                rel="noreferrer"
              >
                DHL · AGB {t('en vervoersvoorwaarden', 'und Versandbedingungen')}
              </a>{' '}
              {t('(voor pakketten)', '(für Pakete)')}
            </li>
          </ul>
          <p>
            {t(
              'Een gewone brief is niet verzekerd en heeft geen track & trace; kies je voor aangetekend (Einschreiben), dan geeft de vervoerder een code en geldt de aansprakelijkheidsregeling uit zijn voorwaarden. Een zoekgeraakte brief meld je binnen 30 dagen bij ons; wij dienen de klacht bij de vervoerder in en houden je op de hoogte. Vergoeding volgt de vervoerder en is beperkt tot wat in zijn voorwaarden staat.',
              'Ein normaler Brief ist nicht versichert und hat keine Sendungsverfolgung; bei Einschreiben gibt der Carrier eine Nummer aus und es gilt seine Haftungsregelung. Einen verlorenen Brief meldest du innerhalb von 30 Tagen bei uns; wir reichen die Reklamation beim Carrier ein und halten dich auf dem Laufenden. Die Erstattung richtet sich nach dem Carrier und ist auf das in seinen Bedingungen Genannte begrenzt.',
            )}
          </p>
          <h2 id="herroeping" className="font-display scroll-mt-24 border-t pt-6 text-2xl text-ink">
            {t('Herroepingsrecht', 'Widerrufsrecht')}
          </h2>
          <p>
            {t(
              'Je brief wordt op maat gemaakt met jouw tekst, adressen en handtekening, en na betaling direct gedrukt en verzonden. Daarom geldt voor een bestelde brief in principe geen herroepingsrecht. Twijfel je of je brief goed is? Mail ons vóór je bestelt, dan kijken we mee. Een digitale pdf die je zelf downloadt, valt wel onder de gewone regels.',
              'Dein Brief wird nach deinen Angaben mit Text, Anschriften und Unterschrift gefertigt und nach der Zahlung sofort gedruckt und versendet. Für einen bestellten Brief gilt daher grundsätzlich kein Widerrufsrecht. Bist du unsicher, ob dein Brief stimmt? Schreib uns vor der Bestellung. Für eine selbst heruntergeladene PDF gelten die üblichen Regeln.',
            )}
          </p>
          <h2 id="colofon" className="font-display scroll-mt-24 border-t pt-6 text-2xl text-ink">
            {t('Colofon', 'Impressum')}
          </h2>
          {/* De blokhaken zijn bewust zichtbaar: dit zijn de velden die de
              eigenaar moet invullen voordat dit live gaat (zie ook docs/DEPLOY). */}
          <dl className="grid gap-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
            {[
              [t('Handelsnaam', 'Firma / Inhaber'), '[CollaBrains Office · eigenaar]'],
              [t('Adres', 'Anschrift'), '[straat, postcode, plaats, land]'],
              [
                t('Contact', 'Kontakt'),
                '[telefoon] · support@collabrains.nl',
              ],
              [t('KvK', 'Registereintrag'), t('[KvK-nummer]', '[HRB 000000, Amtsgericht …]')],
              [
                t('Btw', 'Umsatzsteuer'),
                t(
                  '[btw-id NL000000000B00]',
                  '[USt-IdNr. DE000000000] of: “Kleinunternehmer volgens § 19 UStG, geen btw vermeld”',
                ),
              ],
              [
                t('Verantwoordelijk voor de inhoud', 'Verantwortlich nach § 18 Abs. 2 MStV'),
                '[naam, adres]',
              ],
            ].map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-bold text-ink">{label}</dt>
                <dd className="m-0">{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            {t(
              'Wij zijn niet verplicht en niet bereid deel te nemen aan geschillenbeslechting bij een consumentenautoriteit (in Duitsland § 36 VSBG). Klachten behandel je gewoon via support@collabrains.nl.',
              'Wir sind nicht verpflichtet und nicht bereit, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen (§ 36 VSBG). Beschwerden behandelst du einfach über support@collabrains.nl.',
            )}
          </p>
          <p>
            {t(
              'Een onderneming met een Nederlandse inschrijving die aan Duitse klanten verkoopt, moet in Duitsland een Impressum volgens § 5 DDG kunnen tonen: naam, adres, snelle contactweg (e-mail is genoeg), rechtsvorm en — bij een UG of GmbH — het handelsregister en de vertegenwoordiger. Een kleinondernemer zonder btw-plicht zet in plaats van een USt-IdNr. de § 19 UStG-regel erbij. Vul de haken hierboven in en het klopt voor beide landen.',
              'Ein Unternehmen mit niederländischer Eintragung, das an deutsche Kundinnen verkauft, braucht in Deutschland ein Impressum nach § 5 DDG: Name, Anschrift, schneller Kontaktweg (E-Mail genügt), Rechtsform und — bei UG oder GmbH — Handelsregister und Vertretungsberechtigter. Ein Kleinunternehmer ohne Umsatzsteuerpflicht setzt statt der USt-IdNr. den Hinweis nach § 19 UStG. Füll die Klammern oben aus, dann stimmt es für beide Länder.',
            )}
          </p>
          <p>
            CollaBrains Office ·{' '}
            <a className="text-brand" href="https://collabrains.nl/contact">
              CollaBrains.nl
            </a>
          </p>
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}
