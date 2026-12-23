# Acceptatierapport per sprint

Alle rollen zijn door één AI-agent uitgevoerd; reviews zijn zelfreviews.
Legenda: ✅ aangetoond · 🟡 deels · ❌ open.

## Per sprint

| Sprint | Rollen | Opgeleverd voor launch | Criteria |
| --- | --- | --- | --- |
| S0 | SE-01, SE-02 | `01`, `02` | ✅ aannames en scope; 🟡 ZIP niet beschikbaar |
| S1 | SE-02, SE-03, SE-10 | `03`, `04`, tokens, componenten, Duitse teksten | ✅ design system; 🟡 teksten niet door moedertaalredacteur of jurist getoetst |
| S2 | SE-06, SE-07, SE-08 | Schema, 2 migraties, API, statusmachine, historie | ✅ migratie en isolatietests; ❌ persoonlijke medewerkersaccounts |
| S3 | SE-05, SE-04 | Alle modules, medewerkersqueue | ✅ responsive, lege en fouttoestanden; 🟡 toegankelijkheid alleen automatisch |
| S4 | SE-09, SE-10 | Braini regelgebaseerd, `05` | ✅ grenzen getest |
| S5 | SE-11, SE-04, SE-08 | Tests, `06`, `07` | ✅ portaaltests; 🟡 3 bestaande tests falen al vóór dit werk, 3 wisselvallig |
| S6 | SE-12, SE-13, SE-01 | Feature flag, `08`, `10` | 🟡 plan klaar; monitoring, support-eigenaar en training niet ingericht |

## Acceptatiecriteria uit de opdracht

| Criterium | Status | Toelichting |
| --- | --- | --- |
| Betrouwbare Duitse dienst, bankapp-helderheid, CollaBrains | 🟡 | Gebouwd; oordeel is aan eigenaar en gebruikers |
| Geen overheidsimitatie of schijnverbondenheid | ✅ | Geen symbolen; disclaimer op elke klantpagina |
| Paars/navy zonder marketingoverdaad | ✅ | Tokens en schermcontrole |
| Braini herkenbaar, rechtsonder, geen verzonnen status | ✅ | Regelgebaseerd; tests |
| Modules responsive, toegankelijk, getest op fout en leeg | 🟡 | Responsive en toestanden getest; a11y niet onafhankelijk |
| Privacy, security, verantwoordelijkheden, historie | 🟡 | Kernmaatregelen getest; juridisch en organisatorisch open |
| Uitvoerbaar release-, support- en rollbackplan | 🟡 | Geschreven, niet geoefend |

## Advies: **no-go** voor productie, **go** voor interne pilot met fictieve data

Voor productie eerst B1–B6 en B8 uit `10-risicos-besluiten.md`, een groene CI op Node 24, en een
onafhankelijke toegankelijkheids- en securitytoets.
