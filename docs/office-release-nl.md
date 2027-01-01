# CollaBrains Office — vrijgave en koppelingen

## Office Premium: de scanner als abonnement

De documentscanner is gratis en volledig in de browser: tot tien pagina's,
camera of bestanden, randdetectie, perspectiefcorrectie, draaien, bijsnijden,
kleurfilters, herschikken, delen, pdf downloaden en tekstherkenning met
tesseract op het apparaat zelf. Office Premium verplaatst de tekstherkenning
naar onze eigen server (sneller en beter voor Nederlands en Duits), bewaart
scans in je persoonlijke archief — alleen als je daar zelf voor kiest — en geeft
je de persoonlijke klant-inbox.

Ondertekenen van pdf's (`/pdf-ondertekenen`) is gratis tot drie keer zonder
account en nog eens drie keer met een account. Daarna koop je een tegoed of
neem je Premium, dat onbeperkt ondertekenen bevat. De pdf zelf verlaat je
apparaat nooit: alleen de teller staat op onze server.

Prijs, voorwaarden en opzeggen staan op `/prijzen` en in *Mijn gegevens*;
opzeggen kan maandelijks via de beheerpagina van Stripe.

## Twee verschillende applicaties

Deze wijzigingen horen bij de Office-variant met de globe (basis `2a65351`). Dit is **niet** de GitHub-productiebranch `cb-dejager/CB-OFFICE:CB-LIVE-PRODUCTION` (vergelijkingsversie `7adb94c`). Die gebruikt onder andere PostAI-tabellen, een eigen autorisatie- en prijsmodel, een mailworker en eigen koppelingen. Een commit hier is geen deploy, PR of database-upgrade van PostAI.

- Gebruik voor deze variant een eigen PostgreSQL-database en een afgeschermde staginghost. Geen gedeeld volume of hergebruik van de live database. Laat `OFFICE_CHECKOUT=preview` en productiegeheimen leeg. Maak een backup en test herstel voordat je een bestaande omgeving wijzigt.
- De opstartcontrole stopt automatisch migreren bij een afwijkende `orders`- of `users`-structuur. Dat is een extra vangnet, geen vervanging voor databasenscheiding. Gebruik geen `drizzle-kit push` op productie. `0001_office_feedback.sql` is alleen voor dit Office-schema.
- Voor een port naar de productiebranch: behoud daar de historie, bestaande sessies, WebAuthn-instellingen, checkout en worker. Koppel de scanner via de bestaande invoer van de generator. De productieheaders moeten cameratoegang op de scannerpagina voor de eigen origin toestaan. Controleer handmatig op iOS Safari via een eigen HTTPS-tabblad. Ingesloten previews vereisen toestemming van de bovenliggende pagina voor camera, delen en passkeys.
- Plaats het merkblok daar in de gezamenlijke klantmailtemplate, niet in aangeleverde brieven. Maak bij een port van de teller een eigen beoordeelde migratie en een betrouwbaar criterium voor live versus proefbetaling: alleen `status='sent'` is **niet** genoeg. Gebruik de productieprijzen uit de bestaande prijsmodule. Schakel de teller tot die tijd niet in. Geen wijzigingen nodig in Authelia, NetBird, n8n, Paperless of andere stacks voor een lokale preview.

## Feiten en beoordeling

`shippingProof()` telt één brief per order van een niet-demo-account met live checkout, betaal- én verzendmoment en status `sent`. Een test, afdruk of download is geen verzending. De status is afgifte aan de vervoerder, geen bezorggarantie. Verwijderde orders tellen niet meer mee. Bij nul of een onbereikbare database wordt geen verzendcijfer getoond.

Een eigenaar kan op de detailpagina van een verzonden bestelling één score van 1 t/m 5 geven, wijzigen of intrekken. Alle scores hebben hetzelfde gewicht. Pas bij drie beoordelingen staan het gemiddelde en aantal op de homepage. Er worden geen profielnamen of citaten gepubliceerd. De score valt onder de bestaande export en verwijdering. De link in de verzendmail opent de betreffende bestelling; zonder geldige sessie is een passkey vereist.

Standaard is de aanduiding **Verzending via**. Gebruik `DEUTSCHE_POST_PARTNERSHIP_CONFIRMED=true` alleen als de samenwerking en het gebruik van die claim formeel zijn goedgekeurd. De vervoerderslogo’s duiden de diensten aan, geen endorsement.

## Braini en privacy

De hulpchat kiest lokale, vaste productinformatie in NL/DE, zonder inzage in het account. De chat maakt geen bestellingen en staat niet in de database. Na een schrijfopdracht kan de gebruiker expliciet een voorbeeld kiezen of, bij een geconfigureerde AI-integratie en een ingelogd account, een concept laten genereren. Dan gaat alleen de gekozen opdracht uit de chat naar de bestaande serverroute. Scanbeelden gaan niet naar een derde partij. Voor tekstherkenning worden de pagina's wel naar onze eigen server gestuurd (Paperless), met de persoonlijke tag van de ingelogde gebruiker en de tag `office-scan-tijdelijk`: ze staan daar alleen zolang de herkenning duurt en worden daarna automatisch verwijderd. De herkende tekst staat maximaal een kwartier in de opdracht en verdwijnt daarna. Alleen als de gebruiker in de scanner expliciet **Bewaar in archief** kiest, blijft het document in het persoonlijke archief staan; zonder die keuze bewaren we het niet. Zonder account, met een demo-account of als Paperless niet is geconfigureerd gebeurt de herkenning lokaal in het tabblad en verlaat de pagina het apparaat niet. In de Briefstudio kan de gebruiker er expliciet voor kiezen de herkende tekst als bron voor een AI-concept te gebruiken. Controleer altijd de uitkomst. Een PDF delen opent op geschikte apparaten het deelmenu; de gebruiker kiest de ontvanger zelf.

De orderwachtrij verstuurt bij live betalingen en verzending een bericht in de besteltaal. Tekstversie en HTML zijn aanwezig; Braini en het woordmerk zijn ingesloten via Content-ID. De afzender is Braini van CollaBrains <support@collabrains.nl> met antwoorden naar support@collabrains.nl (zet `MAIL_FROM=braini@collabrains.nl` zodra die mailbox bestaat en geautoriseerd is) (`MAIL_SENDER_NAME`/`MAIL_REPLY_TO` overschrijven dat); de opmaak volgt de site (nachtblauwe kop, violette knop, lavendel blok). Er worden geen externe trackingpixels opgehaald en er wordt niets van buiten geladen. Voor SMTP: `SMTP_HOST`, `SMTP_PORT` (587 met STARTTLS of 465 met TLS), eventueel `SMTP_USER` en `SMTP_PASS`, en `MAIL_FROM`. Gebruik een geverifieerd afzenderdomein en test ontvangst, SPF, DKIM en DMARC. Laat een eigen scheduler `POST /api/cron/order-emails` aanroepen met een aparte bearer-waarde `CRON_SECRET` van minimaal 24 tekens voor uitgestelde pogingen. Echte verzending vereist ook `APP_ORIGIN` (https) en `OFFICE_CHECKOUT=live`.

## Telefonie en WhatsApp later

- `OFFICE_PHONE` en `OFFICE_WHATSAPP` zijn optionele **publieke** zakelijke nummers in internationaal formaat met `+`. Onjuist of leeg betekent geen link. De links openen alleen de telefoon- of WhatsApp-client, zonder bestelnummer of chat. De weergavenaam wordt beheerd bij de zakelijke provider, niet in Next.js.
- De optionele vraagbaak `POST /api/braini/help` is voor een vertrouwde server, bijvoorbeeld de bestaande n8n-instantie op een privénetwerk. Ongeconfigureerd geeft hij 404. Vereist een geldige `APP_ORIGIN` en `BRAINI_RELAY_TOKEN` van minimaal 32 tekens (eigen willekeurig geheim, niet delen met de frontend). Laat de proxy deze route alleen vanaf de eigen backend toelaten. Gebruik `Content-Type: application/json` en `Authorization: Bearer <geheim>`. De enige toegestane velden zijn `locale` (`nl` / `de`) en `question` (1–700 tekens). Geen telefoonnummers, audiobestanden, klantgegevens, documenten of volledige chatgeschiedenis meesturen.
- Antwoordvelden: `name`, `locale`, `topic`, `text`, `url` en `handover`. Bij `handover` menselijke hulp aanbieden, niet automatisch een gesprek of ticket starten. Standaard maximaal 240 aanvragen per uur per proces. Sla geen vraag of token in logs op. Deze route verstuurt **geen** WhatsApp-berichten en neemt geen telefoongesprekken aan. Beheer providerverificatie, toestemming, toegestane WhatsApp-templates, routering, spraakherkenning en doorverbinden in de betreffende diensten. Sluit geen ongecontroleerde publieke providerwebhooks direct op deze FAQ-route aan.

## Vindbaarheid en beheer

Stel `APP_ORIGIN` in op de echte publieke basis-URL van de gekozen omgeving. De standaard voor canonieke links is `https://next.collabrains.nl`. Nederlandse en Duitse openbare URL’s (`?taal=de`) staan in `/sitemap.xml`, met `hreflang` en `x-default`. Privéroutes zijn niet opgenomen. Controleer voor vrijgave HTTPS, idempotente redirects, robots, de voorbeeldkaarten en de uiteindelijke URL’s in Search Console. Indexering of een positie in Google kan de app niet garanderen. Beveilig staging aan de proxy; een robotsbestand beveiligt geen gegevens.

Herbouw bij een wijziging van de camera of shaders zo nodig het openingsbeeld met `node scripts/globe-poster.mjs`. Genereer de 1200×630-deelkaarten met `node scripts/build-social.mjs` tegen de lokale preview. Merkbestanden: [CollaBrains](https://collabrains.nl/logo/), [PostNL](https://cdn.postnl.nl/images/icons/svg/logo-default.svg), [Deutsche Post](https://commons.wikimedia.org/wiki/File:Logo_Deutsche_Post_2019.svg). Kustlijnen: [Natural Earth 1:50m land](https://www.naturalearthdata.com/), publiek domein. Alle beeldbestanden worden lokaal geserveerd.
