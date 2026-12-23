# Auditrapport – Mijn CollaBrains (Sprint 0)

Datum: 23 december 2026 · Basis: `CB-LIVE-PRODUCTION` @ `b8feebb`

## 1. Inventaris: wat er wél en niet is

| Onderdeel | Bevinding |
| --- | --- |
| ZIP met dossier 497363 | **Niet aanwezig** in workspace of Git. Niet ingezien en nergens gebruikt. |
| CollaBrains-frontend | Aanwezig: deze repository is **PostAI**, een Next.js 16-app (brieven opstellen, printen, versturen; NL/DE). |
| Aparte CollaBrains-website / Figma | Niet aangetroffen. |
| Logo | `public/logo/collabrains-logo.png` (880×361) en `collabrains-logo-wit.png`. |
| Braini | Officiële robot in het logo en als los icoon `public/logo/collabrains-partner-api-icon-512.png`. |
| Kleurtokens | `src/app/globals.css`: violet `brand-600 #6f42ec`, `brand-700 #5b32d6`; warme neutralen. **Geen navy-token.** |
| Gemeten in logo/icoon | Navy `#081030` / `#101838`; violet-blauw `#5048f8` – `#6040f8`. |
| Typografie | Manrope (PostAI). De opdracht vraagt Inter voor het portaal. |
| Authenticatie | E-mail/wachtwoord (scrypt), passkeys, Google/Apple; sessietoken gehasht in PostgreSQL, HttpOnly-cookie, 30 dagen. |
| Rechten | Eigenaar-isolatie per `user_id`; **één gedeeld beheerderswachtwoord**. Geen medewerkersrollen, geen organisaties. |
| Audittrail | `activity_log` (best-effort, fouten worden ingeslikt). Niet geschikt als bindende aanvraaggeschiedenis. |
| Versleuteling | AES-256-GCM-envelop voor PDF's en geheimen (`secure-document.ts`). |
| Privacyrechten | Export- en verwijderroute aanwezig. |
| CI | Draait alleen op `main` en `production-readiness`, **niet** op de productiebranch `CB-LIVE-PRODUCTION`. |
| Repositoryzichtbaarheid | **Publiek** op GitHub. |

Basislijn vóór wijzigingen: typecheck groen; lint 0 fouten, 1 waarschuwing; 138 unittests groen, 1 overgeslagen.

## 2. Referentieanalyse

Bekeken op 23-12-2026. Alleen publieke pagina's; niet ingelogd. Formulieren en de persoonlijke omgeving zelf zijn daarom **niet** beoordeeld.

### OpenKreishaus (openkreishaus.lkleer.de)
- Startpagina als vraag-en-antwoord: wat kan ik, moet ik registreren, hoe betaal ik.
- "Meistgenutzte Online-Dienstleistungen" als korte tekstlijst, daarna "Alle Dienstleistungen".
- Gebruik als gast mogelijk; sommige aanvragen vragen zwaardere authenticatie.
- Cookiekeuze met gelijkwaardige weigeroptie; sessiewaarschuwing.

### eServices Bundesagentur für Arbeit
- Gegroepeerd op levenssituatie, met sprunglinks; actieve werkwoorden ("beantragen", "mitteilen", "einlegen").
- Volgens de officiële eServices-flyers: veilig Postfach, tussentijds opslaan, Bearbeitungsstatus volgen, documenten nasturen, Verlauf van ingediende aanvragen, afspraken inzien.

### Overgenomen principes (geen vormgeving of teksten)
1. Taakgericht: ingangen heten naar wat iemand wil doen.
2. Vaste volgorde: invullen → controleren → bewust verzenden → ontvangstbevestiging → verloop.
3. Tussentijds opslaan als concept.
4. Berichten en documenten bij de zaak.
5. Rustige lijsten in plaats van marketingkaarten.

## 3. Aannames (door de eigenaar te bevestigen)

| # | Aanname |
| --- | --- |
| A1 | Het portaal wordt een aparte zone `/portal` binnen de bestaande app; PostAI blijft ongewijzigd. |
| A2 | UI-taal is Duits (Sie-vorm). Nederlands volgt eventueel later. |
| A3 | CollaBrains is een particuliere dienstverlener zonder overheidsbevoegdheid. Het portaal kent daarom **geen** status "bewilligt/genehmigt". |
| A4 | Aanvragen zijn opdrachten aan CollaBrains. Doorsturen naar een instantie gebeurt niet automatisch. |
| A5 | Diensttypen in de MVP: hulp bij een schrijven, documentencontrole, gesprek/terugbelverzoek, algemene vraag. |
| A6 | Geen juridisch advies (Rechtsdienstleistungsgesetz); inhoudelijke beoordeling is niet toegezegd. |
| A7 | Medewerkers werken in de MVP via de bestaande beheerdersauthenticatie. Persoonlijke medewerkersaccounts zijn een voorwaarde voor productie. |
| A8 | Testdata is fictief. Het dossier 497363 komt nooit in deze publieke repository. |

## 4. Risico's uit de audit

Zie `10-risicos-besluiten.md`.
