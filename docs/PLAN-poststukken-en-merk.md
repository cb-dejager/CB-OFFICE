# Plan: poststukken, prijs per pagina en de merknaam

Stand van zaken van de zeven punten uit de opdracht, in de volgorde waarin ze
zijn opgepakt. Bij elk punt staat wat er nu werkt, waar het zit en wat er nog van
jou nodig is. Alles is op deze branch (`arena/3e5c0aad-cb-office`) gebouwd en
getest; **uitrollen doet Dokploy**, niet deze branch.

## Wat er nu klaar is

| # | Punt | Status | Waar |
| --- | --- | --- | --- |
| 1 | Scanopties op de ondertekenpagina | **klaar** | `PdfSigner`, `/scanner?next=sign`, `verify-sign.mjs` |
| 2 | Globe als hero op het inlogscherm | **klaar** | `/login` had hem al; `docs/idp/` voor de externe IdP |
| 3 | Pocket ID → CollaBrains-ID | **klaar als set** | `docs/idp/` (naam, logo, CSS, stappenplan) |
| 4 | Juridische pagina's incl. PostNL en Deutsche Post | **klaar** | `/juridisch`: vervoer + herroepingsrecht |
| 5 | Archief zonder papier | **klaar** | betaalde brief → persoonlijk Paperless-archief |
| 6 | Barcode en automatisch verzendlabel | **klaar** | `src/lib/shipping/*`, `/api/orders/[id]/label` |
| 7 | Prijs per pagina, Sendcloud/Deutsche Post | **klaar, koppelingen wachten op sleutels** | `src/lib/pricing.ts`, `labels.ts` |

## Fase 1 · De brief wordt een poststuk (punt 6 en 7)

**Wat het doet.** Elk poststuk krijgt één code: `CB` + jaar + tien tekens uit het
order­nummer + controleletter (Luhn mod 36). Die code staat als QR in het
adresvenster van de brief en als tekst eronder; de QR verwijst naar de track &
trace-link zodra de vervoerder die geeft, anders naar `CBO:<code>`, zodat de
printkamer hem altijd kan scannen. Bij de overgang naar betaald maakt
`ensureLabel()` de code aan en vraagt hij het label op: Sendcloud, Deutsche Post
Partner-API of — zonder sleutels — ons eigen A6-label met dezelfde QR.

**Waarom het zo is gebouwd.**

- Eén code per poststuk, niet per bestelling: een herdruk krijgt dezelfde code,
  want de code wordt geclaimd met `where barcode is null`.
- Een dubbele of late webhook levert nooit een tweede code of label op; de
  betaalroute doet hetzelfde werk als de webhook.
- Een mislukte koppeling laat de bestelling met rust (`labelStatus='failed'`) en
  is met **Label opnieuw** in het beheerscherm te herhalen.
- Simulaties (`OFFICE_CHECKOUT=preview`) gebruiken nooit een echte koppeling,
  dus testen kost geen porto.

**Wat jij nog doet.** Zet in Dokploy de sleutels uit de tabel in
`docs/DEPLOY.md` (§ Barcode en verzendlabel). Zonder sleutels werkt alles, maar
dan print de printkamer ons eigen label in plaats van dat van de vervoerder.

**Bewijs.** `tests/shipping.test.ts` (17 tests) controleert de code, de
controleletter, de QR-inhoud, de positie in het venster (geen adresregel onder de
QR) en welke koppeling gekozen wordt; `tests/db/labels.test.ts` bewijst dat één
bestelling één code en één label krijgt en dat een tweede ronde niets verandert.
De QR's in de gegenereerde pdf's zijn met een decoder teruggelezen:
`CBO:CB26K7F3A9C21B4` op de brief en de track & trace-link op het label.

## Fase 2 · De prijs volgt het aantal pagina's (punt 7)

`src/lib/pricing.ts` is de enige plek met bedragen: per vervoerder en methode een
basisbedrag tot twee pagina's en een bedrag per extra pagina. Nu:

| Methode | Tot 2 pagina's | Per extra pagina |
| --- | --- | --- |
| PostNL standaard | € 1,49 | € 0,25 |
| PostNL aangetekend | € 3,99 | € 0,25 |
| Deutsche Post Warenpost | volgt dezelfde staffel | € 0,25 |

Het checkout-scherm telt de pagina's van de echte brief (`previewPages`), toont
het aantal en legt de meerprijs uit. Bij het reserveren van de bestelling wordt de
prijs vastgezet (`priceFor(...)`), zodat een latere tariefwijziging een lopende
bestelling niet verandert. Bedragen uit een vervoerder-API komen nooit in de
code; die staffel is de jouwe en pas je in één tabel aan.

## Fase 3 · Juridisch op orde (punt 4)

`/juridisch` heeft nu, naast privacy en voorwaarden:

- **Vervoer door PostNL en Deutsche Post** — met links naar de algemene
  voorwaarden van PostNL, de AGB Brief van Deutsche Post en de DHL-AGB, met
  documenttitel en stand-datum in plaats van overgetypte clause's.
- **Herroepingsrecht** — dat de brief op maat is en de uitzondering geldt, en wat
  er gebeurt als er al gedrukt is.
- De toestemming bij het afrekenen noemt de vervoerder en linkt dezelfde
  voorwaarden, met een eigen regel over het herroepingsrecht (in Duitsland moet
  de klant dat vóór de bestelling weten).
- Een spronglijst bovenaan (Privacy · Concepten · Voorwaarden · Vervoer ·
  Herroeping · Colofon) en ankers per sectie, zodat `/juridisch#vervoer` en
  `/juridisch#herroeping` werken vanuit de checkout en vanuit supportmails.
- De titel en omschrijving voor de zoekmachine noemen de vervoerders en het
  herroepingsrecht; `tests/seo-pages.test.ts` bewaakt dat elke publieke pagina in
  twee talen een echte vertaling houdt.

## Fase 4 · Scannen en ondertekenen in één ronde (punt 1)

Naast de dropzone op `/pdf-ondertekenen` staat **Scannen en ondertekenen**
(`/scanner?next=sign`). De scanner toont dan **Onderteken deze pdf** naast **Pdf
downloaden**; de pdf gaat via de bestaande eenmalige overdracht naar
`/pdf-ondertekenen?pick=…` en ligt daar direct op tafel. Niets gaat naar de
server: geen upload, geen tijdelijke opslag.

`scripts/verify-sign.mjs` doet de hele ronde: scannen, overdragen, handtekening
zetten, downloaden, teller op 2 van 3.

## Fase 5 · Archief zonder papier (punt 5)

Dezelfde pdf die naar de printer gaat, gaat bij de overgang naar betaald naar het
persoonlijke Paperless-archief van de afzender (`orders.archived_at`, migratie
0009). Eén document per bestelling: de kolom wordt met een voorwaardelijke update
geclaimd, dus een dubbele webhook levert nooit een tweede exemplaar. Zonder
archief of bij een gastbestelling gebeurt er niets en blijft de bestelling werken.
De klant ziet **Bewaard in je archief** bij het poststuk.

## Fase 6 · De naam en het gezicht (punt 2 en 3)

Office heet overal **CollaBrains Office** en de inlogpagina `/login` heeft de
globe al als hero. Draait er daarnaast een Pocket ID voor de andere diensten, dan
maakt `docs/idp/` daar **CollaBrains-ID** van:

- `collabrains-id.css` — globe-hero, glasachtige kaart, violette knop; de opmaak
  hangt aan `form:has(input[type='password'])`, dus niet aan veranderlijke
  klassennamen;
- `collabrains-id-logo.svg` en `collabrains-id-logo-dark.svg`;
- `README.md` met vijf stappen (naam, logo, huid, mail, OIDC-client).

De CSS is naast elkaar op 1440 px en 390 px gerenderd voordat hij hier belandde:
de kaart blijft binnen het scherm en de globe schuift nooit over de invoervelden.

## Fase 7 · Post van Braini (betalen en mailen)

De betaalpagina's en de klantmails spreken dezelfde taal als de app.

- **Afzender:** `Braini van CollaBrains <support@collabrains.nl>`, antwoorden
  naar `support@collabrains.nl`. support@ bestaat al en mag via de SMTP-provider
  versturen; zodra `braini@collabrains.nl` is aangemaakt en met SPF/DKIM/DMARC is
  geautoriseerd, zet je `MAIL_FROM=braini@collabrains.nl` — de naam blijft,
  alleen het adres verandert. Verstuur je zelf een brief per mail, dan gaat
  het antwoord naar jouw eigen adres.
- **Opmaak:** dezelfde kleuren als de site — nachtblauwe kop met het logo,
  violette knop, lavendel Braini-blok, een tabel met bestelling, vervoerder en
  bedrag, en een voettekst met privacy/voorwaarden. Geen trackingpixel, niets
  van buiten geladen, en een complete tekstversie.
- **Toon:** de mail begroet je bij naam en is geschreven door Braini ("ik zet je
  brief in de drukrij", "ik meld me weer"), met een eerlijke regel als er geen
  track & trace is.
- **Betaalpagina's:** bij het afrekenen staat nu een Braini-blok met wat er na de
  betaling gebeurt (bedrag inclusief postzegel, betaling bij Stripe, printen en
  overdragen aan de vervoerder). Kom je terug van Stripe, dan zegt de
  bestelpagina of de betaling al binnen is of nog wordt gecontroleerd — met de
  waarschuwing niet nog eens te betalen.

## Wat er nog moet gebeuren (buiten deze branch)

1. **Uitrollen.** Dokploy, service-branch op `release/next`. Mergen deployt niets.
2. **Sleutels zetten** (alleen als je de echte koppelingen wilt): `SENDCLOUD_*`
   en/of `DP_PARTNER_*`. `node scripts/preflight.mjs` zegt dan
   `shipping — Sendcloud labels + own barcode per poststuk`.
3. **IdP aankleden** met de set uit `docs/idp/` (tien minuten).
4. **Stripe:** `STRIPE_PRICE_CREDITS` en `STRIPE_CREDITS_PER_PACK` staan nog
   open van de vorige ronde; zonder die twee verkoopt de onderteken-tool geen
   tegoed.

## Zo controleren we het

```bash
npx vitest run                     # 130 tests, incl. prijs, barcode, QR-positie, SEO
npm run test:db                    # 88 tests, incl. label, archief, bestellingen
npm run lint && npx tsc --noEmit
node scripts/preflight.mjs         # shipping-regel, compose-dekking
node scripts/verify-sign.mjs       # scannen → ondertekenen → downloaden
```
