# Toegankelijkheid, security en privacy

## Toegankelijkheid (doel: WCAG 2.2 AA)

Gebouwd: skiplink, zichtbare focus, gekoppelde labels, hints en fouten, foutoverzicht met focus, status
als tekst, Braini als dialoog met Escape en focusherstel, menuknop op mobiel.

Gecontroleerd: axe (WCAG 2.0–2.2 A/AA) zonder meldingen op de geteste schermen (zie `07`). Twee gevonden
gebreken zijn hersteld: links in tekst alleen herkenbaar aan kleur, en Escape die niet werkte nadat in
Braini een vraag was verstuurd.

**Niet gecontroleerd:** schermlezers, 200–400 % zoom, hoogcontrast, Firefox, Safari, echte mobiele
apparaten en gebruikers. Er wordt geen conformiteit geclaimd. Of het BFSG van toepassing is moet
juridisch worden beoordeeld.

## Dreigingsmodel

| Dreiging | Maatregel | Getest |
| --- | --- | --- |
| Gegevens van een ander lezen of wijzigen | Queries filteren op eigenaar; vreemd ID geeft 404 | ja |
| Toegang zonder sessie | 401; pagina's leiden naar login | ja |
| Cross-site verzoek | `Sec-Fetch-Site`-controle, 403 | ja |
| Gelijktijdige of dubbele indiening | Rijvergrendeling en versienummer | ja |
| Historie herschrijven | Databasetrigger weigert UPDATE | ja |
| Schadelijke upload | Type op inhoud, 8 MB, max. 100 per gebruiker, als download met `nosniff` | type en download |
| Documenten uit de database lezen | Versleutelde opslag, SHA-256-controle | versleuteling |
| Massa-invoer | Limieten per gebruiker, per serverproces | nee |
| Medewerker ziet concepten | Queue en download sluiten concepten uit | ja |
| Misbruik door medewerker | Auditlog; **geen persoonlijke accounts** | nee |

## Privacy en verantwoordelijkheden

- Minimalisatie: vier aanvraagsoorten met beperkte velden; Braini bewaart geen vragen.
- Inzage en wissen: de bestaande export bevat de portaaldata met documenten; accountverwijdering wist ze (getest).
- Transparantie: onafhankelijkheidsregel op elke pagina en `/portal/informationen`.
- Historie: wie (klant of medewerker), wanneer, welke statusstap en welke versie is verzonden.
- Klant controleert gegevens en bewaakt termijnen. CollaBrains behandelt de aanvraag en beslist niet namens
  instanties. De beheerder is verantwoordelijk voor hosting en sleutels.
- Open: bewaartermijnen, verwerkingsregister, verwerkersovereenkomsten, DPIA, juridische teksten.

**Oordeel:** bovenstaande technische maatregelen zijn voor zover aangegeven met tests aangetoond. Zonder
B1, B2, B5 en B8 uit `10` is productie met echte klantdata niet verantwoord.
