# Testrapport

Datum: 23-12-2026. Omgeving: sandbox (2 cores, 4 GB), Node 22.22.3 (project vraagt Node ≥ 24),
PostgreSQL 18, Chromium via @sparticuz/chromium. Alleen fictieve data.

## Uitslag op de eindstand

| Controle | Uitslag |
| --- | --- |
| Typecheck | geslaagd |
| Lint | 0 fouten, 1 bestaande waarschuwing (`tests/preview.spec.ts`) |
| Unit-tests | 154: 153 geslaagd, 0 gefaald, 1 overgeslagen |
| Databaseschema (`db:check`) | geslaagd |
| Productiebuild | geslaagd |
| Portaal-browsertests (6 scenario's) tegen de productiebuild | 6 geslaagd |
| Portaal-browsertests tegen de devserver | 5 geslaagd in de volledige run; het 6e vond een fout, is na herstel apart geslaagd |

## Wat de portaaltests dekken

1. Anoniem: 401 en doorverwijzing naar login.
2. Lege toestanden van 8 schermen bij 390, 768 en 1440 px: geen horizontale scroll, Braini in beeld, axe bij 390 en 1440.
3. Volledige route: ontbrekende velden, verkeerd bestandstype, concept, Braini-grens, controlestap,
   verzenden, rückfrage, opnieuw verzenden, afsluiten.
4. Mobiel menu, termijn, afspraak, Braini-doorverwijzing, antwoord van medewerker.
5. Laadfout met opnieuw proberen, onbekende aanvraag, verlopen sessie.
6. API: vreemde gebruiker (404), concepten onzichtbaar voor medewerkers, cross-site, gelijktijdig
   verzenden, onveranderlijke historie, versleuteling, export en wissen.

## Gevonden en hersteld

- Links vanuit Braini wezen naar niet-bestaande pagina's (nu ook een unit-test).
- Braini herkende "Wie wird das Wetter?" als hulpvraag over de aanvraag.
- Escape sloot Braini niet na het versturen van een vraag.
- Links in tekst waren alleen door kleur herkenbaar.
- Medewerkers: tekst die tijdens het opslaan werd getypt, werd gewist.
- Medewerkers: afgeronde aanvragen telden mee in de limiet van 200, waardoor nieuwe konden wegvallen.

## Bestaande PostAI-tests (regressie)

Alle specbestanden zijn in delen gedraaid; de complete suite in één keer lukte niet (geheugen).

- **Falen ook zonder deze wijzigingen** (zelfde drie tests op een schone kopie van `b8feebb`):
  `notifications.spec.ts:78`, `preview.spec.ts:216`, `preview.spec.ts:295`.
- **Wisselvallig** (falen in een lange run, slagen apart, ook op deze branch):
  `forms.spec.ts:307`, `guided-start.spec.ts:195`, `social-login.spec.ts:28`.
- 6 Stripe-webhooktests worden zonder `RUN_LOCAL_STRIPE_WEBHOOK_E2E=1` overgeslagen; niet gedraaid.
- De laatste CI-run op `CB-LIVE-PRODUCTION` (23-12, vóór merge van dit werk) faalde al bij de
  Playwright-stap. De oorzaak daarvan is niet onderzocht (log niet op te halen).

## Niet getest

Firefox, Safari, echte telefoons, schermlezers, zoom, belasting, pentest, Docker-image met het
portaal, migratie op een kopie van productiedata, gebruikerstest.
