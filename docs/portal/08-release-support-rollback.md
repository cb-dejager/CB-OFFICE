# Release-, support-, monitoring- en rollbackplan

Status: **plan**. Er is niets uitgerold.

## Release

Go/no-go: besluiten B1–B6 en B8 uit `10` afgerond; CI groen op Node 24; back-up en hersteloefening;
productie met eigen database en eigen sleutel.

1. Back-up van de database.
2. Migraties `0022_portal` en `0023_portal_history_append_only` draaien (compose-service `migrate`); alleen toevoegingen.
3. Uitrollen met `PORTAL_ENABLED=0`; controleren dat PostAI gewoon werkt.
4. Testomgeving met `PORTAL_ENABLED=1`: registreren, aanvraag, medewerkersstap, export, wissen.
5. Kleine pilot, daarna pas breder. Er is nog geen link vanuit PostAI naar het portaal.

## Support en medewerkersproces

- `/admin` ontgrendelen, dan `/admin/portal`; minimaal tweemaal per werkdag.
- Volgorde: oudste aanvraag, onbeantwoorde berichten, afspraakverzoeken.
- Bij Rückfrage en afsluiten is een toelichting verplicht. Schrijf nooit dat een instantie iets heeft toegekend.
- Dreigende termijn: direct naar de instantie of rechtsbijstand verwijzen.
- Privacyverzoek of incident: naar de privacyverantwoordelijke; datalek binnen 72 uur beoordelen en zo nodig melden.
- Training (1 uur): statusverloop, toon, grenzen van Braini, omgang met gegevens.
- Communicatie bij de pilot: wat het portaal wel en niet doet en waar men hulp krijgt.

## Monitoring en feedback

Bestaand: `/api/health` en serverlogs. **Nog niet ingericht:** alarmering. Te bewaken: 5xx op
`/api/portal/*`, mislukte uploads, leeftijd van de oudste open aanvraag, databaseruimte, back-ups.
Analytics (nog niet gebouwd): alleen tellingen zonder inhoud. Feedback: pilotgebruikers via het
Postfach; in de eerste maand wekelijks bespreken.

## Rollback

1. `PORTAL_ENABLED=0` en de app herstarten: portaalpagina's en -API's geven 404, data blijft staan.
2. Zo nodig de vorige image terugzetten; de extra tabellen storen de oude versie niet.
3. Tabellen niet verwijderen. Herstel uit back-up alleen bij datacorruptie.
4. Klanten met lopende aanvragen informeren en buiten het portaal verder helpen.

Export en wissen via het account blijven ook met uitgeschakeld portaal werken.
