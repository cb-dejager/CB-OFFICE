# Teamplan, taakmatrix en sprintplanning

## Werkvorm

Het "team" bestaat uit **rollen die door één AI-agent worden uitgevoerd**, niet uit dertien mensen.
SE-xx is de senior-engineerrol, PL-xx de productlaunchrol van hetzelfde gebied. Reviews tussen rollen
zijn zelfreviews. Onafhankelijke controle (toegankelijkheid, pentest, juridisch, gebruikerstest) moet
door mensen gebeuren en staat als open punt in de acceptatie.

## Taakmatrix

| Expertisegebied | Senior engineer | Productlaunch-taken | Deliverables | Afhankelijkheden | Acceptatiecriteria |
| --- | --- | --- | --- | --- | --- |
| 1. Product strategy & launch | SE-01 Product Lead | PL-01: scope, roadmap, release readiness, analytics, feedbackloop, go/no-go | Scope, sprintplan, besluitenlijst, acceptatierapport | Audit | MVP-scope vast; elk criterium heeft status met bewijs |
| 2. UX & informatiearchitectuur | SE-02 UX/IA | PL-02: taakscenario's, gebruikerstestplan | Navigatie, flows, schermspecificaties | 1 | Elke hoofdtaak ≤ 2 klikken vanaf dashboard; controlestap vóór verzenden |
| 3. Design system | SE-03 Design Systems | PL-03: merkbewaking, do/don't | Tokens, componenten, richtlijnen | 2, logo-assets | Logo/Braini ongewijzigd; navy navigatie, paarse primaire actie; radius 14–22 px; Inter; geen gradients |
| 4. Accessibility & inclusie | SE-04 A11y | PL-04: Barrierefreiheitsinformation, BFSG-route | A11y-rapport, tests | 3, 5 | WCAG 2.2 AA-doel; toetsenbord; focus zichtbaar; contrast ≥ 4,5:1; fouten gekoppeld aan velden |
| 5. Frontend | SE-05 Frontend | PL-05: browser-/apparaatmatrix | `/portal`-modules, componenten | 3, 6 | Geen horizontale scroll op 390/768/1440 px; laad-, leeg- en fouttoestand per module |
| 6. Backend/API | SE-06 Backend | PL-06: medewerkersqueue, datamigratie | Schema, migratie, API, statusmachine, historie | 1, 7 | Alleen geldige statusovergangen; historie niet wijzigbaar; dubbele indiening onmogelijk |
| 7. Authenticatie & rechten | SE-07 IAM | PL-07: rollenplan medewerkers | Hergebruik sessies, eigenaarscontrole | 6 | 401 zonder sessie; andermans ID geeft 404; beheerroutes gescheiden |
| 8. Security & privacy | SE-08 Security | PL-08: verwerkingsregister-input, bewaartermijnen, DPIA-check | Dreigingsmodel, privacyrapport | 6, 7 | Uploads versleuteld; export/verwijdering dekt portaaldata; geen inhoud in logs |
| 9. Braini | SE-09 AI | PL-09: gedragsregels, escalatieproces | Gedragsspec, testcases, component | 6 | Antwoorden alleen uit eigen data met bron; nooit een verzonnen status; doorverwijzing altijd mogelijk |
| 10. Content & juridisch | SE-10 Content | PL-10: Impressum, Datenschutz, AGB-input | Duitse teksten, disclaimers | 8 | Onafhankelijkheid zichtbaar; geen overheidstaal of -symbolen |
| 11. QA | SE-11 QA | PL-11: testprotocol, regressiepoort | Unit- en E2E-tests, testrapport | 4–9 | Foutpaden, lege staten, mobiel en Braini-grenzen geautomatiseerd getest |
| 12. DevOps & release | SE-12 DevOps | PL-12: flag, monitoring, rollback | CI-aanpassing, releasechecklist | 11 | Portaal uitschakelbaar zonder dataverlies; migratie additief; build groen |
| 13. Productlaunch-team | SE-13 Operations | PL-13: support, training, communicatie, nazorg | Support- en launchplan | 1, 6, 12 | Iedere ingediende aanvraag heeft een medewerkersactie en eigenaar |

## Sprints

| Sprint | Inhoud | Leads | Exitcriterium |
| --- | --- | --- | --- |
| S0 | Audit, plan, matrix | SE-01, SE-02 | Aannames en risico's vastgelegd |
| S1 | IA, tokens, componenten, teksten | SE-02, SE-03, SE-10 | Design system gedocumenteerd |
| S2 | Datamodel, API, rechten, historie | SE-06, SE-07, SE-08 | Migratie draait; isolatietests groen |
| S3 | Schermen en modules, medewerkersqueue | SE-05, SE-04 | Alle modules bruikbaar, responsive |
| S4 | Braini | SE-09, SE-10 | Grenzentests groen |
| S5 | Test, a11y, security | SE-11, SE-04, SE-08 | Testrapport met echte uitslagen |
| S6 | Release, support, rollback, acceptatie | SE-12, SE-13, SE-01 | Go/no-go-advies |

## Scope MVP

**In:** dashboard, dossiers, aanvragen met status en verloop, berichten, documenten, termijnen en
afspraken, Braini (regelgebaseerd), medewerkersqueue, feature flag.

**Buiten:** betalingen in het portaal, eID/BundID, koppelingen met instanties, e-mail-/pushmeldingen,
generatief taalmodel in Braini, meertaligheid, persoonlijke medewerkersaccounts.
