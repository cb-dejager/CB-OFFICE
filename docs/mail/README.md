# DIN 5008 Form B brievenservice

Aparte module naast PostAI: `src/lib/mail`, `src/app/v1`, `/admin/post-scan`. Alleen Muster-frankering;
`LIVE_DV` wordt geweigerd.

## Bestanden hier

- `kalibratie-din5008-b.pdf` – meetlinialen, venster, 100 × 100 mm controlevlak, echte codes op hun plek.
- `voorbeeld-amtsgericht.pdf` – fictieve rechtbankbrief.

Opnieuw maken: `npm run mail:samples`.

## Keuzes waar de opdracht niet klopte of niets zei

| # | Punt | Gekozen |
| --- | --- | --- |
| 1 | Voorbeeld `CB26-0048197` voldoet niet aan Luhn | Luhn over jaar + volgnummer: volgnummer 004819 geeft `CB26-0048194`. §2 noemt ook `CB26-004819` (zonder controlecijfer) |
| 2 | DataMatrix van 11 mm past niet in de onderbalk 78,5–88,5 mm | Start op 77,5 mm; 1,5 mm onderspeling blijft |
| 3 | Max. 4 regels, maar bedrijf + afdeling + naam + straat + plaats is 5 | Maximum gehandhaafd; de aanvrager moet kiezen of samenvoegen |
| 4 | "Geen leestekens aan regeleinde" raakt `e. V.` | `e. V.`, `Co.`, `Inc.`, `Ltd.` zijn toegestaan |
| 5 | CANCELLED had geen overgang | Vanuit CREATED, PRINTED en READY_FOR_PICKUP |
| 6 | Geen beveiliging genoemd | Bearer-sleutel `MAIL_API_KEY` (≥ 32 tekens) of beheersessie; anders 401 |
| 7 | Geen opslag van de pdf in het datamodel | Extra kolom `pdf_data`, versleuteld; extra tabel voor de teller |
| 8 | Spoed niet gedefinieerd | Bij rechtbanken komt een ingevulde `deadline_date` altijd in de onderwerpregel |
| 9 | Plaats van de barcode | Gecentreerd op x = 68 mm (strepen 39,7–96,3), zodat ze bij schuiven in de envelop zichtbaar blijven |
| 10 | Balkbreedte | 0,339 mm (4 punten bij 300 dpi); stille zones ≥ 3,4 mm |

## API

Authenticatie: `Authorization: Bearer $MAIL_API_KEY`.

```bash
curl -X POST $URL/v1/mail-items -H "Authorization: Bearer $MAIL_API_KEY" -H "Content-Type: application/json" -d '{
  "recipient_type": "court",
  "recipient_lines": ["Amtsgericht Musterstadt", "Zivilabteilung", "Gerichtsstraße 1", "12345 Musterstadt"],
  "reference": "12 C 345/26",
  "deadline_date": "2027-01-15",
  "sender": { "name": "Erika Muster", "street": "Beispielweg 7", "postal_code": "15230", "city": "Frankfurt (Oder)" },
  "subject": "Klageerwiderung",
  "paragraphs": ["..."],
  "signer_name": "Erika Muster",
  "attachments": []
}'
```

| Endpoint | Antwoord |
| --- | --- |
| `POST /v1/mail-items` | 201 met `id`, `barcode`, `status`, `pdf_url`, `pdf_sha256`; 422 met foutcode |
| `GET /v1/mail-items/{barcode}/pdf` | pdf, header `X-Mail-Barcode` |
| `POST /v1/mail-items/{barcode}/scan` | 200 (`duplicate`, `ready_count`); 409 `invalid_transition`, `already_in_status`, `idempotency_conflict`; 404 `unknown_barcode`; 422 `invalid_barcode` |
| `GET /v1/mail-items?status=…` | `count` en maximaal 500 `items` |
| `POST /v1/integrations/paperless/link` | `adapter: "mock"` betekent dat er **niets** in Paperless is geschreven |

Optionele velden: `salutation`, `closing`, `vermerke` (max. 2), `attachments`, `sender.phone`, `sender.email`.
`POST /v1/mail-items` is niet idempotent: herhalen maakt een tweede brief.

## Fysieke test (nog niet uitgevoerd)

1. Print het kalibratieblad op "Werkelijke grootte". Meet het vlak: 100 × 100 mm (± 0,5).
2. Print het voorbeeld, vouw op 105 en 210 mm, stop het in een DIN-lang vensterenveloppe.
3. Schud de brief naar alle vier hoeken. Beide codes plus witruimte moeten steeds zichtbaar zijn.
4. Scan 10× door de folie; noteer scanner, printer, dpi en uitslag.

Rekenkundige aandachtspunten voor stap 3 (envelop 220 × 110, venster 90 × 45; controleer je eigen maten):
de brief kan ongeveer 10 mm opzij en 5 mm omhoog of omlaag schuiven. De DataMatrix staat volgens de
opdracht op x = 20 mm, precies op de vensterrand, en kan dus haar linker witruimte verliezen.

## Nog open

- Fysieke print- en scantest (acceptatiecriteria 1 en 2).
- Docker-image met Alpine-Chromium is niet gebouwd of getest.
- Paperless-HTTP-adapter is alleen tegen een nagebootste server getest; de ingest-worker is fase 2
  (`findBarcodes` staat klaar).
- Vraag Deutsche Post of een Muster-DataMatrix op echte post mag staan. Zij is geen frankering;
  echte post moet apart gefrankeerd worden.
- Bewaartermijn en wisverzoeken: `mail_items` bevat namen en adressen en is niet aan een account gekoppeld;
  het scanlog is bewust niet wijzigbaar.
- `operator_id` en `station` komen van de client; met één beheerwachtwoord is niet bewezen wie scande.
