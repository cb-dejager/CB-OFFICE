# Open risico's en besluitenlijst

## Besluiten die de eigenaar moet nemen (vóór productie)

| # | Besluit | Voorstel | Gevolg als het open blijft |
| --- | --- | --- | --- |
| B1 | Persoonlijke medewerkersaccounts met rollen (nu: één gedeeld beheerwachtwoord) | Verplicht vóór productie | Niet aantoonbaar wie een status wijzigde of een document opende |
| B2 | Juridische teksten: Impressum, Datenschutzerklärung, AGB, Barrierefreiheitsinformation | Door een jurist laten opstellen of toetsen | Geen verantwoorde lancering |
| B3 | Afbakening tot het Rechtsdienstleistungsgesetz voor "Hilfe bei einem Schreiben" | Juridisch advies vragen | Risico op niet-toegestane rechtsdienstverlening |
| B4 | Bewaartermijnen voor dossiers, documenten en auditlog | Per categorie vastleggen, automatisch opschonen bouwen | Strijd met dataminimalisatie |
| B5 | DPIA: dossiers kunnen gezondheids- of sociale gegevens bevatten (art. 9 AVG/DSGVO) | DPIA vóór echte klantdata | Onbeheerst privacyrisico |
| B6 | Eigenaar en reactietijd voor de medewerkersqueue | Eén verantwoordelijke plus vervanger | Aanvragen blijven liggen |
| B7 | E-mailmelding bij nieuw bericht of statuswijziging | Na MVP, zonder inhoud in de mail | Klant merkt reacties niet op |
| B8 | Virusscan op uploads | Verplicht vóór productie | Medewerker kan een schadelijk bestand downloaden |

## Open risico's

| # | Risico | Kans / impact | Maatregel nu | Rest |
| --- | --- | --- | --- | --- |
| R1 | Gedeeld beheerderswachtwoord | hoog / hoog | Flag uit in productie; concepten niet zichtbaar in de queue | B1 |
| R2 | Aanvraaggegevens en berichten zijn niet op veldniveau versleuteld (documenten wel) | middel / hoog | Toegang alleen via eigenaarscontrole | Database- en back-upversleuteling regelen |
| R3 | Geen virusscan | middel / hoog | Alleen PDF/JPG/PNG op inhoud herkend; altijd als download | B8 |
| R4 | Rate limiting geldt per serverproces | laag / middel | Limieten per gebruiker | Gedeelde opslag bij meerdere instanties |
| R5 | Medewerkerspagina: 300 nieuwste berichten (een ouder onbeantwoord bericht kan wegvallen), maximaal 200 open aanvragen | laag / middel | MVP-volume | Paginering en databasefilter "onbeantwoord" |
| R6 | Antwoorden en afspraakbevestigingen staan in de auditlog, niet in de onveranderlijke aanvraaghistorie | laag / laag | Auditlog | Zo nodig uitbreiden |
| R7 | Historie is beschermd tegen wijzigen, niet tegen verwijderen door een databasebeheerder (nodig voor het wisrecht) | laag / middel | Databaserechten | Externe ondertekende logopslag overwegen |
| R8 | Braini herkent vragen met trefwoorden | hoog / laag | Zegt dat hij het niet weet en biedt doorverwijzing | Testvragen uit gebruik toevoegen |
| R9 | Geen onafhankelijke toegankelijkheidstoets, pentest of gebruikerstest | – | Geautomatiseerde tests | Door mensen laten uitvoeren |
| R10 | Het ZIP-dossier 497363 was niet beschikbaar en is niet gebruikt | – | Aannames A1–A8 in `01-audit.md` | Eigenaar controleert op ontbrekende eisen |
