# Plan: pdf ondertekenen als vindbare tool, met tegoed of abonnement

Dit is het plan bij de opmerking "de bestand-scan is niet zo mooi als eerder, en
het moet een tool worden die mensen vinden op Google als ze zoeken: pdf
ondertekenen, 3× gratis tekenen en daarna credits of abonnement". Het bestaat
uit drie dingen die los te leveren zijn: **(1)** de scanner teruggeven wat hij
kwijt is, **(2)** een echte onderteken-tool voor pdf's, **(3)** de grens
erbij: drie gratis, daarna tegoed of abonnement.

**Status: gebouwd en getest.** De vier open vragen uit §6 zijn beantwoord; wat er
besloten is en wat er nu staat, staat in §7. De bedragen zelf zijn nog van jou:
die komen uit Stripe (`STRIPE_PRICE_CREDITS`) en de packgrootte uit
`STRIPE_CREDITS_PER_PACK`, nooit uit de code.

---

## 1 · Waarom de scan nu minder mooi voelt

Niet de bewerkfuncties zijn weg — ze werken nog (draaien, bijsnijden, kleur,
verwijderen, ongedaan maken, volgorde, pdf). Wat weg is, is **de ruimte om ze te
gebruiken**:

| | Nu (demo) | Sinds de Premium-poort |
| --- | --- | --- |
| Pagina's combineren | 1 | was 10 |
| Volgorde wijzigen | niets te ordenen | was de kern van de tool |
| Draaien/bijsnijden | werkt, maar op één pagina | was meer werk waard |
| Tekst herkennen | lokaal in de browser | was idem, gratis |

Een pdf van twee pagina's levert nu één pagina plus een uitleg. Dat is precies
"niet met meerdere pagina's, niet met draaien", en het is mijn poort die dat
doet — niet een bug.

**Belangrijker: die onderdelen kosten ons niets.** Combineren, draaien,
bijsnijden en tekstherkenning gebeuren volledig in de browser van de klant. Wat
wél geld kost, is de server-OCR (Paperless), het archief en de inbox. De poort
zit dus op het verkeerde been van het product: hij remt de demo die ons niets
kost en laat de kosten buiten schot.

**Voorstel (in dit plan aangenomen):**

- **Gratis, zonder account**: de volledige browser-scanner — tot tien pagina's,
  combineren, draaien, bijsnijden, kleuren, verwijderen, ongedaan maken, pdf
  downloaden, tekst herkennen in de browser.
- **Premium**: tekstherkenning op onze eigen server (sneller, beter Nederlands
  en Duits, en het enige dat de pagina's ons laat kosten), bewaren in het
  archief, de persoonlijke inbox, en straks **onbeperkt ondertekenen**.
- De hint boven de scanner wordt geen rem maar een aanbod: "dit doet je browser;
  met Premium doen wij het op onze server".

Dat maakt de tool weer zoals hij was én maakt Premium eerlijker te verkopen.

---

## 2 · De tool: pdf ondertekenen

**Wat het doet.** Je sleept een pdf naar de pagina, kiest een handtekening
(tekenen met pen, typen in een handschrift-letter, of je eigen afbeelding),
zet hem op de juiste plek en maat op de juiste pagina, en downloadt de pdf.
Meerdere handtekeningen per document (bijvoorbeeld ook een datum of paraaf)
moeten kunnen — dat is wat mensen met een contract doen.

**Hoe het technisch werkt.** De pagina's komen uit `pdfjs-dist` (al in gebruik
door de scanner), de handtekening tekenen we met de bestaande
`SignaturePad`/`InkMark` (al in gebruik door de Briefstudio), en het resultaat
schrijven we met `pdf-lib` terug in de originele pdf. Dat laatste is een nieuwe
kleine dependency, maar het is de reden om het te doen: **de tekst in de pdf
blijft scherp en selecteerbaar**, in plaats van dat we pagina's als plaatje
platdrukken (wat de meeste gratis tools doen). Dat is meteen een verkoopargument
en een eerlijk antwoord op "is dit hetzelfde bestand?".

Alles gebeurt in de browser. De pdf gaat niet naar onze server — dat is een
privacybelofte die we kunnen houden en die in de copy vooraan staat.

**Waar het staat.** `/pdf-ondertekenen` (Nederlands), met Duitse copy op
dezelfde URL via `?taal=de`, precies zoals de rest van de site dat doet
(canonical + hreflang). Eén pagina, één onderwerp, geen menu dat afleidt.

---

## 3 · De grens: 3 gratis, dan tegoed of abonnement

Drie lagen, in deze volgorde:

1. **Anoniem**: 3 ondertekeningen, geteld in de browser. Geen account, geen
   e-mail, geen wachtwoord. De uitvoer krijgt een kleine voetregel
   ("gemaakt met CollaBrains Office – pdf ondertekenen"), zodat de gratis
   versie zichzelf terugverdient aan vindbaarheid in plaats van aan ergernis.
2. **Tegoed (credits)**: na inloggen kun je een pack kopen — het bedrag staat in
   Stripe (`STRIPE_PRICE_CREDITS`), het aantal ondertekeningen in
   `STRIPE_CREDITS_PER_PACK` (standaard 10). Losse aankoop, geen abonnement,
   blijft staan tot het op is. Zonder voetregel. Is er geen prijs ingesteld, dan
   verdwijnt de knop — we tonen nooit een verzonnen bedrag.
3. **Office Premium**: onbeperkt ondertekenen, plus de Premium-kant van de
   scanner (server-OCR, archief) en de persoonlijke inbox. Maandelijks opzegbaar
   via de beheerpagina — dat bestaat al.

**Waarom deze volgorde.** De zoekopdracht "pdf ondertekenen" is een
eenmalige behoefte: iemand heeft nú een contract en zoekt de snelste weg. Een
account vóór de eerste handtekening verliest die bezoeker. Drie gratis is
genoeg om te voelen dat het werkt en te kort voor wie structureel ondertekent —
en dat is precies de koper.

**Waar de teller staat — besloten: hybride.** Drie anoniem op het apparaat
(`localStorage`, sleutel `office.signatures.free`), daarna nog eens drie met een
account (server, per gebruiker). De drempel blijft laag voor wie één contract
heeft, en wie vaker ondertekent heeft een reden om een account te nemen. Wie de
anonieme teller bewust leegt, was toch geen klant; de server telt voor
ingelogde gebruikers altijd zelf.

**Wat er in de database bij moet** (Drizzle, één migratie):

- `credit_entries` — `id, user_id, delta (int), reason (text), stripe_session_id
  (unique, nullable), created_at`. Een ledger, geen saldo-kolom: elke
  bijschrijving is te herleiden tot een betaling en elke afschrijving tot een
  ondertekening. Saldo = som. Een `stripe_session_id` met unieke index maakt de
  webhook idempotent (Stripe stuurt events opnieuw).
- `signature_jobs` — `id, user_id, pages, paid_with, created_at`. Voor de
  telling, de fraudegrens en een eerlijk antwoord op "hoeveel gebruiken mensen
  dit". `paid_with` zegt of het een gratis beurt (`free`), een tegoed
  (`credit`) of een abonnement (`premium`) was.
- `saved_signatures` — nog niet gebouwd. Een bewaarde handtekening is een
  aparte wens (en een aparte privacyvraag); nu teken je per sessie opnieuw.

**Endpoints.**

- `GET /api/sign/status` → wat mag deze bezoeker nog, en met welk saldo.
- `POST /api/sign/consume` → registreert één ondertekening (en schrijft één
  credit af als de gratis telling op is). Weigert met `402` als er niets meer
  is; de client toont dan de twee knoppen (tegoed of abonnement).
- `POST /api/sign/checkout` → Stripe Checkout in `mode: payment` met
  `metadata.kind = 'credits'`, `office_user_id` en `credits`, plus
  `client_reference_id`; de webhook schrijft bij.
- Webhook: in `handleStripeCallback` een tweede tak op metadata, naast de
  bestaande briefbestelling. Zelfde idempotentie-eis.

---

## 4 · Vindbaarheid (SEO)

Het doel is niet "mooie metadata", het is: ranken op de zoekopdracht waarin
iemand een handtekening nodig heeft, en die persoon meteen de tool geven.

**Waar we op mikken.** Nederlands: *pdf ondertekenen*, *pdf ondertekenen
gratis*, *handtekening zetten op pdf*, *digitaal ondertekenen pdf*, *pdf
invullen en ondertekenen*, *pdf signeren*. Duits: *PDF unterschreiben*, *PDF
unterschreiben kostenlos*, *Unterschrift in PDF einfügen*, *PDF signieren
online*. Eén pagina per onderwerp; geen tweede pagina die met de eerste
concurreert.

**Op de pagina zelf.**

- Title: `PDF ondertekenen — gratis handtekening zetten (zonder account)`.
  Description met de drie gratis en "je pdf blijft in je browser".
- H1 met de zoekterm, daaronder meteen de tool (geen scrollen naar de knop) —
  Google beoordeelt de pagina op wat een bezoeker doet, niet op de tekst eromheen.
- Drie stappen, en een blok "wat het kost": 3 gratis, daarna tegoed of
  abonnement. Geen verrassing na het ondertekenen; dat is ook een
  ranking-factor (mensen klikken terug naar de zoekresultaten als het tegenvalt).
- FAQ met wat mensen echt vragen: *is een zo ondertekende pdf rechtsgeldig?*
  (nee, dat is een gewone elektronische handtekening; voor gekwalificeerd
  ondertekenen zijn er andere partijen — dat zeg ik liever eerlijk dan dat een
  klant erachter komt), *blijft de tekst scherp?* (ja), *where does my file go?*
  (nergens heen).
- Interne links: vanaf `/scanner` ("nog een handtekening nodig?"), `/gratis`,
  `/sjablonen`, de footer onder een nieuwe kop **Tools**, en terug.
- Structured data: `SoftwareApplication` (met `offers` voor het gratis gebruik),
  `HowTo` voor de drie stappen, `FAQPage`, `BreadcrumbList`. De bestaande
  `officeSchema()` blijft op de homepage; deze pagina krijgt zijn eigen set.
- Sitemap + hreflang NL/DE, en een eigen deelkaart (1200×630) — de bestaande
  kaarten zijn merkkunst, deze moet de tool laten zien.

**Snelheid en techniek.** De pagina rendert tekst-first (server-side), de
pdf-bibliotheken laden pas bij de eerste upload — net als de scanner dat al
doet met `pdfjs-dist`. De tool zelf is één route met lazy imports, geen tweede
`node_modules`-duwtje in de eerste paint.

**Meten.** Search Console op de nieuwe URL, en `signature_jobs` vertelt hoeveel
er echt ondertekend wordt. Zonder die twee is "goede SEO" een mening.

---

## 5 · Wat er in welke stap komt

| Stap | Inhoud | Leverbaar als |
| --- | --- | --- |
| 1 | Scanner gratis terug (tien pagina's, draaien, bijsnijden, tekst lokaal), hint wordt aanbod, `/prijzen`-copy bij | klein, één PR, met de bestaande browsercontrole uitgebreid |
| 2 | `/pdf-ondertekenen` met de tool, nog zonder poort (iedereen onbeperkt), plus de copy en de structured data | de tool staat, SEO begint te lopen |
| 3 | Tegoed + abonnement: migratie, ledger, `/api/sign/*`, Stripe-pack, webhook, poort op de uitvoer | de grens zit erop |
| 4 | SEO-uitbouw: Duitse copy, HowTo/FAQ-data, interne links, deelkaart, Search Console | groei meten |

Stap 1 en 2 zijn samen ongeveer het werk van de Premium-poort die er nu zit;
stap 3 is de eerste keer dat we geld vragen voor iets anders dan post verzenden.

---

## 6 · Wat ik van je nodig heb

1. **De scanner gratis terug?** Mijn advies: ja (het kost ons niets, en het is
   wat je "mooi" noemt). Premium blijft dan de server-OCR, het archief, de
   inbox en onbeperkt ondertekenen.
2. **Waar telt de 3?** Anoniem op het apparaat (advies), of verplicht een
   account, of drie anoniem en daarna nog eens drie met account.
3. **Wat kost een handtekening?** Pack-grootte en bedrag voor tegoed, en of
   Premium onbeperkt ondertekenen bevat (advies: ja).
4. **Voetregel in de gratis pdf?** Klein regeltje onderaan (advies: ja, dat is
   de eerlijke ruil voor gratis), of liever helemaal schoon en alleen de teller.

---

## 7 · Besluiten en wat er nu staat (30 december 2026)

De vier vragen uit §6 zijn beantwoord. Dit is wat er daarna is gebouwd.

| Vraag | Besluit | Wat dat in de code betekent |
| --- | --- | --- |
| Scanner gratis terug? | **Ja, volledig** | `PAGE_LIMIT = 10` voor iedereen; geen demopoort meer. Gratis = combineren, draaien, bijsnijden, volgorde, tekst herkennen in de browser (`tesseract`, `recognizePagesSmart({ server: false })`). Premium = server-OCR, archief, inbox, onbeperkt ondertekenen. |
| Waar telt de 3? | **3 anoniem op het apparaat + 3 met account** | Anoniem: `localStorage` onder `office.signatures.free` (gelezen met `useSyncExternalStore`, dus geen hydration-verschil). Account: `users`-rij met `free`/`credit`/`premium`-volgorde in `consumeSignature()`. |
| Wat kost het? | **Tegoedpack én Premium met onbeperkt ondertekenen** | `STRIPE_PRICE_CREDITS` + `STRIPE_CREDITS_PER_PACK` (default 10). Zonder prijs-id verbergt de tool het pack. Premium bevat onbeperkt ondertekenen. |
| Voetregel in de gratis pdf? | **Ja, klein** | `watermarkText()` zet één regel onderaan: "Gemaakt met CollaBrains Office · pdf ondertekenen". Weg bij tegoed of Premium. |

**Wat er staat.**

- `/pdf-ondertekenen` — NL/DE, eigen `publicMetadata()`, `SoftwareApplication` +
  `HowTo` + `FAQPage`, in de sitemap, en gelinkt vanuit de footer, `/scanner` en
  `/prijzen`.
- `src/lib/sign-pdf.ts` — pdf.js leest, `pdf-lib` schrijft; de tekst in de pdf
  blijft scherp en selecteerbaar, en `pdfRectForMark()` zet de handtekening ook
  goed bij een gedraaide pagina (0/90/180/270).
- `src/components/sign/PdfSigner.tsx` — slepen, pagina kiezen, klikken om te
  plaatsen, verslepen, formaat, verwijderen. Eerst de pdf maken, dán afboeken:
  wie tegen de grens aanloopt, verliest geen tegoed aan een bestand dat hij niet
  krijgt.
- `credit_entries` + `signature_jobs` (migratie `0007`), `src/lib/credits.ts`,
  `src/lib/sign-quota.ts`, de drie `/api/sign/*`-routes en de
  `kind === 'credits'`-tak in `handleStripeCallback`.
- Controles: `tests/sign-geometry.test.ts` (plaatsing en rotatie),
  `tests/credits-config.test.ts` (prijs/pack-configuratie),
  `tests/db/sign-quota.test.ts` (tellen, 402, idempotente bijschrijving),
  `scripts/verify-sign.mjs` (uploaden → typen → plaatsen → downloaden, teller
  3 → 2, daarna het aanbod) en de aangescherpte `verify-scanner.mjs`
  (twee pagina's gratis, geen serveraanroep, geen archief).

**Wat nog van jou komt.** Het Stripe Price-id voor het pack en de packgrootte in
de omgeving (zie issue #93), en de branch van de Dokploy-service op
`release/next` zetten — mergen alleen deployt niets.
