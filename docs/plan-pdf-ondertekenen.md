# Plan: pdf ondertekenen als vindbare tool, met tegoed of abonnement

Dit is het plan bij de opmerking "de bestand-scan is niet zo mooi als eerder, en
het moet een tool worden die mensen vinden op Google als ze zoeken: pdf
ondertekenen, 3× gratis tekenen en daarna credits of abonnement". Het bestaat
uit drie dingen die los te leveren zijn: **(1)** de scanner teruggeven wat hij
kwijt is, **(2)** een echte onderteken-tool voor pdf's, **(3)** de grens
erbij: drie gratis, daarna tegoed of abonnement.

Bedragen en packgroottes staan hieronder als `bedrag?` — die zijn van jou, niet
van mij. Al het andere is een ontwerpkeuze die ik kan verantwoorden.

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
2. **Tegoed (credits)**: na inloggen kun je een pack kopen — `bedrag?` voor
   `aantal?` ondertekeningen. Lose aankoop, geen abonnement, blijft staan tot
   het op is. Zonder voetregel, en je handtekening wordt bewaard zodat je hem
   niet opnieuw hoeft te tekenen.
3. **Office Premium**: onbeperkt ondertekenen, plus de Premium-kant van de
   scanner (server-OCR, archief) en de persoonlijke inbox. Maandelijks opzegbaar
   via de beheerpagina — dat bestaat al.

**Waarom deze volgorde.** De zoekopdracht "pdf ondertekenen" is een
eenmalige behoefte: iemand heeft nú een contract en zoekt de snelste weg. Een
account vóór de eerste handtekening verliest die bezoeker. Drie gratis is
genoeg om te voelen dat het werkt en te kort voor wie structureel ondertekent —
en dat is precies de koper.

**Waar de teller staat.** Dit is de enige plek in het plan waar ik een echte
keuze van je nodig heb (zie de vragen onderaan): tellen op apparaat is
drempelloos maar te omzeilen, tellen op account is waterdicht maar vraagt een
inlog vóór de eerste handtekening. Mijn advies: **anoniem 3 op het apparaat,
daarna een account met tegoed** — de drempel laag houden en de omzeiling
accepteren; wie het expres omzeilt, was toch geen klant.

**Wat er in de database bij moet** (Drizzle, één migratie):

- `credit_entries` — `id, user_id, delta (int), reason (text), stripe_session_id
  (unique, nullable), created_at`. Een ledger, geen saldo-kolom: elke
  bijschrijving is te herleiden tot een betaling en elke afschrijving tot een
  ondertekening. Saldo = som. Een `stripe_session_id` met unieke index maakt de
  webhook idempotent (Stripe stuurt events opnieuw).
- `signature_jobs` — `id, user_id (nullable), ip_hash, pages, used_credit
  (bool), created_at`. Voor de telling, de fraudegrens en een eerlijk antwoord
  op "hoeveel gebruiken mensen dit".
- `saved_signatures` — `id, user_id, mark (text, hetzelfde formaat als
  `letters.signature`), created_at`. Zodat een betalende klant zijn handtekening
  hergebruikt in plaats van hem elke keer opnieuw te tekenen.

**Endpoints.**

- `GET /api/sign/status` → wat mag deze bezoeker nog, en met welk saldo.
- `POST /api/sign/consume` → registreert één ondertekening (en schrijft één
  credit af als de gratis telling op is). Weigert met `402` als er niets meer
  is; de client toont dan de twee knoppen (tegoed of abonnement).
- `POST /api/sign/checkout` → Stripe Checkout in `mode: payment` met
  `metadata.credit_pack` en `client_reference_id`; de webhook schrijft bij.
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
