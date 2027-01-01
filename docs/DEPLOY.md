# Deploy & centrale project-omgeving

Eén bron van waarheid voor de hele stack — lokaal én in Dokploy.

## Doel-architectuur (Dokploy)

Drie projecten, netjes gescheiden: **apps waar ze horen, data in één core.**

```
Dokploy project: collabrains-core            ← ALLE databases + gedeelde kernservices
│
├── postgres-office      PostgreSQL 17 · db voor Office
├── postgres-paperless   PostgreSQL 17 · db voor Paperless-ngx
├── postgres-stalwart    PostgreSQL 17 · db voor Stalwart (mail)
├── authelia             Authelia · lichte SSO / forward-auth / OIDC
└── stalwart             Stalwart · mailserver (klant-inboxen + printruimte)

Dokploy project: collabrains-office          ← déze repository
└── office               Compose → Dockerfile (Next.js, poort 3000)
     └─ DATABASE_URL          → postgres-office (via host/NetBird-IP:poort)

Dokploy project: collabrains-infra (of aparte host)   ← de diensten
└── paperless · ollama · (webmail)
```

**Waarom dit werkt:** Dokploy-projecten delen geen netwerk; bereikbaarheid
loopt via de gepubliceerde hostpoort of via NetBird. Daarom krijgt elke
database in de core een eigen gepubliceerde poort (of je gebruikt één
zelf-beheerde Postgres met meerdere databases — zie “Variant” hieronder).

## Wat staat waar in Dokploy

| Plek | Wat | Voorbeeld |
|---|---|---|
| **Collabrains-core → Environment** | Config voor de kernservices (eigen stack, eigen tabblad) | Authelia-secrets, Stalwart-keys — NIET in Office |
| **collabrains-office → Project → Environment** | Gedeelde **dienst**-URL’s (geen wachtwoorden) | `AUTHELIA_URL`, `STALWART_URL`, `PAPERLESS_URL`, `AI_*`, `SMTP_*`, `MAIL_FROM`, `MAIL_SENDER_NAME`, `MAIL_REPLY_TO`, `NETBIRD_*` |
| **App → Environment** (office) | Office-specifiek | `DATABASE_URL`, `STALWART_ADMIN_TOKEN`, `APP_ORIGIN`, `WEBAUTHN_RP_ID`, `STRIPE_*`, `ADMIN_*`, `CRON_SECRET` |

Eén bronregel: **data → core; dienst-URL’s → project-env of app-env; niets
met wachtwoorden in project-env tenzij het een wachtwoord is voor een
gedeelde dienst.** DB-credentials horen niet in het project-env, zodat
nieuwe apps het nooit “per ongeluk” meekrijgen.

## Stap voor stap

### 1 · Core-project + databases + Authelia/Stalwart

> **Raw-compose pakket:** `docs/core/` bevat een kant-en-klare raw
> Dokploy-Compose (`docker-compose.core.yml`, alleen publieke images — raw
> heeft geen build-context, dus de Office-app zit er bewust niet in), plus
> voorbeeldconfiguraties voor Authelia en stap-voor-stap host-/Dokploy-stappen
> in `docs/core/README.md`. De procedure hieronder beschrijft dezelfde route
> in uitgeschreven vorm.

1. **Create Project → `collabrains-core`**.
2. Per dienst: **Create Service → Database → PostgreSQL 17**
   (`postgres-office`, `postgres-paperless`, `postgres-stalwart`).
   - Noteer host:poort per database (Dokploy publiceert elke DB op een eigen poort).
   - Zet backups aan (of een eigen restic/pg_dump-job naar object storage) en **test een restore** —
     de commando's en de herstel-dril staan in *Back-ups, herstel en terugdraaien* onderaan.
3. Maak in hetzelfde core-project de **Authelia**-app: Docker Image `authelia/authelia:4.38` (of de raw-variant `docs/core/docker-compose.core.yml` + `docs/core/`-voorbeeldconfigs), config via volume (users-file met Argon2id-hashes of LDAP-backend; sessie- en encryptie-secrets random). Poort 9091.
4. Maak de **Stalwart**-app: Docker Image `stalwartlabs/stalwart:latest` (controleer de image-tag bij deploy), `/opt/stalwart-mail/etc` op een volume, DB = `postgres-stalwart`. Poorten 25/465/587 (inbound/relay), 993 (IMAP), 443/8080 (JMAP/web/admin). Zet bij voorkeur alleen IMAP/JMAP + webmail achter Authelia/Traefik; MX-poorten publiek bereikbaar met SPF/DKIM/DMARC op het maildomein.
5. **Webmail** (optioneel, eigen app in core of infra): SnappyMail of SOGo — dé interface voor klanten op hun eigen inbox en voor de printruimte. Achter Authelia met groep/`access_control`-regel, of met OIDC tegen Authelia.

> **Variant — één Postgres voor alles:** één zelf-beheerde PostgreSQL-17 in de
> core met aparte databases en rollen. Voordeliger, maar één storing = alles
> down en restore is grover. Prima voor kleine opstellingen.

### 2 · Office koppelen aan de core

In het **app**-tabblad van `office`:

```
DATABASE_URL=postgresql://postgres:GEHEIM@100.64.0.10:5432/office
#    host = NetBird-IP van de Dokploy-host (of 127.0.0.1 als Office en core op
#    dezelfde host draaien en 5432 vrij is)
APP_ORIGIN=https://next.collabrains.nl
WEBAUTHN_RP_ID=next.collabrains.nl
OFFICE_CHECKOUT=test
```

Geen `POSTGRES_PASSWORD` meer nodig in de app; de bundled `database` in
`compose.yaml` bestaat alleen nog als `local`-profiel voor ontwikkelaars.

### 3 · De andere diensten koppelen aan de core

- **Paperless-ngx** (in infra): `PAPERLESS_DBHOST=<core-host>` /
  `PAPERLESS_DBPORT=5433` (of de desbetreffende env-namen van Paperless) +
  credentials.
- **Stalwart** (in core): wijst met zijn DB-config naar `postgres-stalwart`.
- **Authelia** (in core): geen database nodig in de standaard-opzet (users-file/LDAP).
- Bereikbaarheid cross-host: **NetBird** op beide hosts; `ping` de core-host
  vanaf de infra-host. Zelfde host: `127.0.0.1` + verschillende poorten.

## Authelia: wat het wel en niet is

- **Wel:** lichte, snelle forward-auth-gateway voor diensten zónder eigen
  OIDC (webmail, printruimte, Paperless) én een OIDC-provider voor interne
  apps. Eén users-file of LDAP, groepen, access-control-regels per route.
- **Niet:** een passkey-first IdP zoals Pocket ID. Authelia ondersteunt
  WebAuthn als **tweede** factor; de primaire login is wachtwoord/LDAP/file.
  Wil je passkey-only, voeg dan **CollaBrains-ID** toe als aparte app: dat is
  Pocket ID op **`https://auth.collabrains.nl`** met ons merk (naam, logo en
  globe-hero). De kant-en-klare set staat
  in `docs/idp/` met stap-voor-stap-instructies; Office zelf logt in via
  `/login` met passkeys en heeft de globe al.
- **Office-login blijft passkey-only** — Authelia komt daar niet aan; het
  beschermt de omliggende diensten en eventueel het kantoorpaneel.

### 4 · Office-app aanmaken (als je dat nog niet deed)

1. **Create Service → Application** → repo `cb-dejager/CB-OFFICE`, branch `release/next`, build-type **Docker Compose**, bestand `compose.yaml`.
2. Domein → service `office`, poort `3000`, HTTPS aan (Traefik).
3. Project-env (projectbreed, zie `.env.example` sectie 2 & 3): alleen gedeelde **dienst**-URL’s (`AUTHELIA_URL`, `STALWART_URL`, `PAPERLESS_*`, `AI_*`, `SMTP_*`, `NETBIRD_*`) — geen wachtwoorden.
4. App-env: `DATABASE_URL` (→ core-DB), `STALWART_ADMIN_TOKEN` (mail-admin), `APP_ORIGIN`, `WEBAUTHN_RP_ID`, `STRIPE_*`, `OFFICE_CHECKOUT=test`.
5. Deploy. Migraties draaien bij start; check `/api/health` en `/admin`.

## Klant-inboxen via Stripe + Stalwart (inbox creation)

Zo werkt de flow die je voor ogen hebt:

1. Klant kiest een abonnement → Stripe Checkout (`OFFICE_CHECKOUT=test|live`).
2. Stripe-webhook `checkout.session.completed` / `customer.subscription.created`
   → Office markeert het abonnement (Stripe = bron van waarheid).
3. Office vraagt de klant een **handle** te kiezen: `^[a-z0-9]{1,6}$`
   (bijv. `jank`, `b2026`, `mail` + 1 teken). Uniqueness bewaakt Office in
   zijn eigen tabel + Stalwart dwingt uniciteit af.
4. Office roept de **Stalwart admin-API** aan met `STALWART_ADMIN_TOKEN`:
   maak mailbox `<handle>@in.jouwdomein.nl`, gegenereerd wachtwoord (of
   OIDC-only toegang via Authelia).
5. `customer.subscription.deleted` → mailbox opschorten of verwijderen
   (bewaarbeleid vastleggen i.v.m. AVG).
6. **Printruimte-inbox** `post@…`/`wachtkamer@…`: één mailbox, toegang voor
   medewerkers via Authelia-access-regel op de webmail (groep `printroom`).

Office toont dit onder **Mijn gegevens → Mijn inbox**. Geïmplementeerd:
webhook-sync (`customer.subscription.*` → entitlement), `POST /api/inbox`
met handle-validatie (gereserveerde namen blokkeren), Stalwart-aanmaak via
`POST /api/principal` (geverifieerde REST-vorm uit de officiële webadmin).
Migratie `drizzle/0002_inboxes.sql` draait automatisch bij de start.
**Vergrendeling:** opzeggen → status `suspended` (mailbox blijft staan,
AVG-vriendelijk bewaarbeleid is een keuze; er is bewust GEEN auto-delete).
**Nog te doen:** Stripe-abonnement-checkout zelf (vandaag bestaan alleen
one-time letter-orders); maak in Stripe een subscription-price met
`metadata.office_user_id` (of match op customer-email) en zet de webhook ook
op `customer.subscription.created/updated/deleted`.

## Office Premium (abonnement)

Eén abonnement, twee dingen: de **volledige documentscanner** en de
**persoonlijke klant-inbox**. Het recht komt uit Stripe en staat in de
`inboxes`-rij (`customer.subscription.*` → `syncSubscriptionEntitlement`). De
scanner leest dat recht via `src/lib/premium.ts`; er is geen tweede
abonnementsbegrip naast Stripe.

| | Gratis (zonder abonnement) | Office Premium |
|---|---|---|
| Pagina's per scan | 10 | 10 |
| Tekstherkenning | lokaal in de browser (tesseract) | op onze eigen server (Paperless) |
| Pdf downloaden, draaien, bijsnijden, combineren | ja | ja |
| Bewaren in archief | nee | ja, als de klant dat kiest |
| Persoonlijke inbox | nee | ja |
| Pdf ondertekenen | 3 anoniem + 3 met account | onbeperkt, zonder voetregel |

**Instellen (eenmalig):**

1. Maak in Stripe een **product** “Office Premium” met een **recurring price**
   (maandelijks of jaarlijks). Noteer het `price_…`-id.
2. Zet in het project-env: `STRIPE_PRICE_PREMIUM=price_…` (plus
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_ORIGIN`,
   `OFFICE_CHECKOUT=live|test`).
3. Zet de webhook op `customer.subscription.created`,
   `customer.subscription.updated` en `customer.subscription.deleted` — die
   events worden al verwerkt door `/api/stripe/webhook`.
4. `node scripts/preflight.mjs` zegt nu `premium — subscription checkout
   configured`. Zonder `STRIPE_PRICE_PREMIUM` blijft de knop weg en toont
   `/prijzen` geen bedrag; dat is een geldige toestand, geen fout. De scanner
   blijft dan gewoon gratis werken — het abonnement gaat over server-OCR, het
   archief en de inbox, niet over scannen zelf.

**Hoe het loopt:** `POST /api/premium/checkout` maakt een Checkout-sessie
(`mode: subscription`) met het account in `client_reference_id` én in de
metadata van de sessie *en* van het abonnement. De webhook zet de `inboxes`-rij
op `pending` (betaald, nog geen inbox-handle) of `active`; `premiumStatus()`
behandelt beide als premium, `suspended` (opgezegd/verlopen) niet. De prijs op
`/prijzen` komt uit Stripe (`prices.retrieve`), dus nooit een verzonnen bedrag.

**Opzeggen** loopt via `POST /api/premium/portal` → Stripe Billing Portal
(betaalmethode, facturen, opzeggen). Zonder die route zou een klant alleen via
ons kunnen opzeggen; dat hoort niet.

**Handmatig recht geven** (bijvoorbeeld voor een test of een zakelijke klant):
zet een rij in `inboxes` met `status='active'` (of `pending`) en een
`stripe_subscription_id`. Zet er géén abonnement-id in: dan is de rij alleen een
inbox en geen premium.

**Testen zonder Stripe:** `node scripts/verify-scanner.mjs` zet zelf zo'n rij en
een sessie klaar (met `DATABASE_URL`), test eerst de gratis scanner zonder
account (twee pagina's, tekst lokaal, geen archief) en daarna de volledige
Premium-flow, en ruimt het account weer op.

## Tegoed voor pdf ondertekenen (credits)

`/pdf-ondertekenen` laat iedereen drie pdf's gratis ondertekenen (teller in de
browser), daarna nog drie met een account. Wie meer nodig heeft koopt een
**tegoedpack** (`mode: payment`, één keer) of neemt Office Premium, dat
onbeperkt ondertekenen bevat. De pdf zelf wordt nooit geüpload.

**Instellen (eenmalig):**

1. Maak in Stripe een **product** “Tegoed pdf ondertekenen” met een **one-off
   price** (geen recurring). Noteer het `price_…`-id.
2. Zet in het project-env: `STRIPE_PRICE_CREDITS=price_…` en
   `STRIPE_CREDITS_PER_PACK=10` (aantal ondertekeningen per pack; 1–1000).
3. De webhook heeft `checkout.session.completed` nodig — die verwerkt al
   `handleStripeCallback`. Een sessie met `metadata.kind='credits'` wordt alleen
   bijgeschreven in `credit_entries` (idempotent op de sessie-id) en raakt de
   briefbestellingen niet aan.
4. `node scripts/preflight.mjs` zegt `credits — pack configured`. Zonder
   `STRIPE_PRICE_CREDITS` verbergt de tool het pack en verwijst hij naar
   Premium; dat is een geldige toestand, geen fout. Het bedrag komt altijd uit
   Stripe (`prices.retrieve`), nooit uit de code.

**Controleren:** `node scripts/verify-sign.mjs` doet wat een klant doet —
pdf kiezen, handtekening typen, op de pagina klikken, downloaden — en test
daarna de grens (geen download meer, wel het aanbod).

## Barcode en verzendlabel per poststuk

Elk poststuk krijgt één code: `CB` + jaar + tien tekens uit het ordernummer + een
controleletter (Luhn mod 36), samen vijftien tekens. Die code staat als QR in het
adresvenster van de brief en als tekst onder de QR. De QR verwijst naar de
track & trace-link van de vervoerder zodra die er is, anders naar `CBO:<code>`
zodat de printkamer hem altijd kan scannen. `validBarcode()` keurt de
controleletter, dus een typefout valt op vóór er iets gedrukt wordt.

**Wanneer het gebeurt:** bij de overgang naar betaald — zowel in de webhook
(`handleStripeCallback`) als in `/api/orders/[id]/payment`, dus een late of
dubbele webhook maakt nooit een tweede code (`ensureLabel` claimt de code met
`where barcode is null`). Een mislukte koppeling zet `labelStatus='failed'` en
laat de bestelling verder met rust; de knop **Label opnieuw** in het
beheerscherm probeert het nog eens.

| Variabele | Wat het doet |
| --- | --- |
| `SHIPPING_PROVIDER` | `sendcloud`, `deutschepost` of `internal`; leeg = automatisch |
| `SENDCLOUD_PUBLIC_KEY` / `SENDCLOUD_SECRET_KEY` | Sendcloud API-sleutels (Dokploy-secret, nooit in de repo) |
| `SENDCLOUD_SHIPMENT_ID` | id van het shipment in Sendcloud (Verzending → Integraties → Uitgebreid) |
| `DP_PARTNER_URL` / `DP_PARTNER_KEY` | Deutsche Post Partner-API voor Warenpost |
| `DP_PARTNER_PRODUCT` | productcode bij Deutsche Post, standaard `WARENPOST` |

Dezelfde pdf gaat ook naar het persoonlijke archief van de afzender
(`archiveOrderLetter`, kolom `orders.archived_at`): één document per bestelling,
geclaimd met een voorwaardelijke update, dus een dubbele webhook levert nooit een
tweede exemplaar. Zonder `PAPERLESS_URL`/`PAPERLESS_TOKEN` of bij een
gastbestelling gebeurt er niets en blijft de bestelling staan.

Zonder sleutels werkt de keten gewoon door: we drukken ons eigen A6-label
(`/api/orders/[id]/label`) en de brief met QR (`/api/orders/[id]/document`).
Simulaties (`OFFICE_CHECKOUT=preview`) gebruiken **nooit** een echte koppeling,
dus testen kost geen porto. `node scripts/preflight.mjs` meldt
`shipping — own barcode + A6 label with QR` en weigert een half ingestelde
koppeling (één sleutel, of een sleutel zonder shipment-id).

## Klantmails: van Braini, in de kleuren van de site

De twee mails die een klant na een bestelling krijgt ("Betaling gelukt" en "Je
brief is op de post") komen van **Braini van CollaBrains
`<support@collabrains.nl>`**, met **antwoorden naar `support@collabrains.nl`**.

Waarom support@ en niet braini@: de afzender moet een mailbox zijn die bestaat
en die je SMTP-provider mag gebruiken. support@ bestaat al; braini@ is de
eindbestemming. Zodra `braini@collabrains.nl` is aangemaakt en met SPF, DKIM en
DMARC is geautoriseerd, zet je één regel in het project-env:

```
MAIL_FROM=braini@collabrains.nl
```

De naam blijft "Braini van CollaBrains"; alleen het adres verandert. Antwoorden
naar een andere mailbox (bijvoorbeeld office@)? Zet `MAIL_REPLY_TO`. Alle drie
staan in `src/lib/mailer.ts` met een werkende standaard, dus zonder env werkt
het ook. `node scripts/preflight.mjs` controleert of het geldige adressen zijn en
noemt de afzender in de SMTP-regel.

De opmaak is dezelfde als de site (nachtblauwe kop, violette knop, lavendel
blok, logo en Braini als bijlage met een `cid:`-verwijzing). Er zit geen
trackingpixel in en er wordt niets extern opgehaald; de tekstversie is compleet,
zodat een mail zonder HTML ook klopt. Verstuur je zelf een brief per mail, dan
is de afzender hetzelfde adres maar gaat een antwoord naar jouw eigen adres.

## Persoonlijk Paperless-archief (tag per gebruiker)


Elke ingelogde gebruiker krijgt **één eigen afgeschermd archief**; Office toont
alleen diens documenten. De isolatie zit in Paperless zelf, niet in Office:

1. Eerste keer `/archief` bezoekt de gebruiker (of eerste upload), maakt Office
   (lui) een Paperless-tag `office-<user-id-prefix>` aan (bijv.
   `office-3f9a1c2b`) en bewaart de koppeling in tabel `paperless_tags`
   (migratie `drizzle/0003_personal.sql`).
2. Alle lees-requests gaan server-side door met `tags__id__in=<tagId>` en
   alle uploads krijgen die tag mee (`POST /api/documents/post_document/`).
   Een gebruiker kan dus nooit documenten van iemand anders zien of raken.
3. **Scans archiveren:** de klant (of de printruimte namens de klant) gebruikt
   **“Scan archiveren”** op `/archief` (PDF/PNG/JPEG/TIFF, max 16 MB), of —
   nog mooier, zonder Office-code — een **Paperless mail-rule** op de
   klant-inbox/printruimte-mailbox die bijlagen automatisch met de
   klant-tag archiveert. Maak zo’n mail-rule in Paperless (Mail accounts →
   mailbox → rule → bestaande tag `office-<prefix>`); de tag bestaat zodra
   de klant ooit `/archief` bekeek of uploade.
4. **Printruimte namens klant:** de printruimte logt in als zichzelf en
   kan alleen haar eigen archief zien. Wil je dat medewerkers álle klanten
   kunnen zien, dan moet daarvoor een aparte staff-rol komen — die bestaat
   nu bewust niet.

`PAPERLESS_URL`/`PAPERLESS_TOKEN` blijven in het project-env. De token is
een Paperless-API-key; kies de rechten zo klein mogelijk.

## Tekstherkenning (scanner) via Paperless-OCR

De knop **Tekst herkennen** in de scanner gebruikt nu server-side OCR op
jullie eigen ICT: `POST /api/scan/recognize` uploadt elke foto/scanpagina als
document naar Paperless (getagd met de persoonlijke tag) en leest na OCR de
volledige tekst uit (`/api/documents/<id>/` → `content`). Foto's en
bijsneden hoeven dus niet meer door tesseract.js in de browser.

De route blokkeert daar niet meer op: `POST` zet een rij in `scan_tasks` en
antwoordt met **202** en een `taskId`; het OCR-werk loopt daarna door via
`after()` van Next. De client pollt `GET /api/scan/recognize?taskId=…` elke
1,5 s (±3 minuten totaal) en herkent wat dan nog ontbreekt lokaal. Zo kan een
scan van tien pagina's geen ingress-timeout van 60 s meer veroorzaken, en werkt
pollen ook als de volgende aanvraag bij een andere replica binnenkomt. Taken
worden na een kwartier opgeruimd — de rij bevat de herkende tekst, dus die
bewaren we niet langer dan nodig.

- Pagina's van een originele PDF met tekstlaag blijven direct herbruikbaar
  (geen upload, geen OCR, geen kosten).
- Demo-accounts krijgen 403 en vallen automatisch terug op lokale tesseract.
- Pagina's worden **parallel** verwerkt: `PAPERLESS_OCR_CONCURRENCY` pagina's
  tegelijk (standaard 2, max 6). Zet dit lager als Paperless op een kleine host
  draait; elke pagina kost daar OCR-CPU. Het tijdbudget per aanvraag is
  `PAPERLESS_OCR_BUDGET_MS` (standaard 180000 ms); daarna starten geen nieuwe
  pagina's meer.
- Faalt een pagina of valt hij buiten het budget, dan krijgt de client de tekst van
  de pagina's die wél lukten plus de lijst met mislukte paginanummers; alleen die
  pagina's herkent hij lokaal met tesseract. Valt *alles* weg (geen config,
  timeout, OCR-fout), dan valt de scanner volledig terug op lokale tesseract — de
  gebruiker merkt daar niets van, behalve dat herkenning dan lokaal/trager is.
- **Scannen is tijdelijk, bewaren is een keuze.** Een pagina die voor de
  herkenning naar Paperless gaat, krijgt naast de persoonlijke tag de tag
  `office-scan-tijdelijk`. Documenten met die tag worden **niet** in
  `/archief` getoond en verdwijnen automatisch: `DELETE ?taskId=…` zodra de
  gebruiker de tekst meeneemt of op *Verwijder nu* klikt, en anders via de
  opruimtaak (`purgeExpiredScans`) na het kwartier. Kiest de gebruiker
  *Bewaar in archief*, dan haalt `PATCH ?taskId=… {keep:true}` alleen die
  tijdelijke tag eraf en blijft het document staan — opnieuw uploaden zou de
  OCR onnodig laten herdraaien.
- De herkende tekst staat in de `scan_tasks`-rij en verdwijnt met de rij mee
  (uiterlijk een kwartier). Wat de gebruiker niet bewaart, bewaren wij niet.
- De opruimtaak verwijdert alleen documenten die de persoonlijke tag van de
  gebruiker dragen; een verkeerd of geraden document-id raakt dus nooit een
  ander archief. Lukt verwijderen niet (Paperless even weg), dan blijft de rij
  staan voor de volgende ronde — na 24 uur geeft de opruiming het op, zodat de
  tabel niet volloopt. Documenten die dan alsnog achterblijven zijn met de tag
  `office-scan-tijdelijk` in de Paperless-UI te vinden en te wissen.
- Zet op de Paperless-server `PAPERLESS_OCR_LANGUAGE=nld+deu` (standaard is
  alleen Engels) — anders herkent OCRmyPDF Nederlandse/Duitse regels slecht.
- `/api/scan/recognize` is per gebruiker begrensd (`scan` in
  `src/lib/limits.ts`, 20/uur).

## Braini-geheugen per gebruiker

Onder **Mijn gegevens → Braini-geheugen** stelt elke gebruiker afzendernaam,
toon (formeel/vriendelijk), afsluiting en een over-mij-tekst (max 500 tekens)
in. Deze voorkeuren worden **server-side** in de system-prompt van de
AI-brief geïnjecteerd (`/api/generate`) — niet in de bron-tekst en niet
mensen-gedeeld. Table `braini_memory` (migratie 0003). De hulpchat en de
relay (`/api/braini/help`) gebruiken het geheugen bewust niet (die zijn
publiek/extern zonder accountgegevens).

**Wel/geen AI:** zonder `AI_PROVIDER`/`AI_API_KEY` (of Ollama) werkt Braini
als voorbeeldmodus; het geheugen beïnvloedt dan alleen de weergave-velden,
niet echt output. Zet de AI-sleutel in het project-env (`AI_*`) om echte
generatie aan te zetten.

## Account verwijderen en exporteren (AVG)

**Exporteren** (`GET /api/privacy/export`, knop onder *Mijn gegevens*) geeft één
JSON-bestand met alles wat een `userId` draagt: account, brieven en versies,
contacten, profielen, deadlines, bestellingen met hun berichten, passkey-metadata
(naam, toestel, laatste gebruik — niet de publieke sleutel), inbox, Braini-geheugen,
kennisgevingen, archiefdocumenten en de archieftag. Komt er een tabel met een
`userId` bij, zet hem daar ook in; de test `tests/db/account-erasure.test.ts` en
de export horen dezelfde lijst te dekken.

**Verwijderen** (`POST /api/privacy/delete`) doet twee dingen:

1. **Boekhouding blijft.** Betaalde, gedrukte en verzonden live-bestellingen
   blijven als financiële regel staan (ordernummer, bedrag, datums, status,
   betaalreferentie) omdat de boekhouding die zeven jaar moet kunnen aantonen.
   Alle persoonsgegevens eromheen worden gewist: ontvanger, afzender, onderwerp,
   brieftekst, formuliervelden, snapshot, trackingcode, gastmail en de koppeling
   naar de brief. De order hangt daarna aan geen enkel account meer.
2. **Al het andere verdwijnt**: brieven, versies, contacten, profielen, inbox,
   passkeys, Braini-geheugen, deadlines, kennisgevingen, scanopdrachten, lopende
   proef-/testbestellingen en — via de tag — het hele Paperless-archief.

Een live-bestelling die nog niet betaald of verzonden is (`pending`,
`processing`) blokkeert het verwijderen met een 409; dat is dezelfde regel als in
de beheerroute die financiële records beschermt.

**Als Paperless niet bereikbaar is** tijdens het verwijderen gaat het account
gewoon weg (de klant vroeg erom), maar de documenten blijven liggen. De server
schrijft dan een regel in de log:

```
[privacy] Paperless-restanten voor verwijderd account: tag office-<prefix> (N document(en), lijst compleet: false)
```

Ruim dat met de hand op: open Paperless → *Tags* → `office-<prefix>` → alles
selecteren → verwijderen. Via de API kan het ook in één keer:

```bash
curl -s -X POST "$PAPERLESS_URL/api/documents/bulk_edit/" \
  -H "Authorization: Token $PAPERLESS_TOKEN" -H 'Content-Type: application/json' \
  -d '{"documents": [<ids>], "method": "delete", "parameters": {}}'
```

Die tag is uniek per gebruiker en wordt niet hergebruikt zolang de prefix
(8 tekens van het user-id) niet opnieuw voorkomt.

## Lokaal ontwikkelen

```bash
cp .env.example .env          # DATABASE_URL niet nodig lokaal
# vul APP_ORIGIN=http://localhost:3000, WEBAUTHN_RP_ID=localhost, POSTGRES_PASSWORD in
docker compose --profile local up --build
docker compose --profile local --profile ai up --build   # + Ollama
node scripts/preflight.mjs
```

## Standalone: alles op één host (geen Dokploy)

`compose.standalone.yml` draait de **complete stack zelfstandig** op één host:
Office-app + PostgreSQL 17 (migraties lopen automatisch bij het opstarten via
`src/instrumentation.ts`) + optioneel Paperless-OCR en Ollama. Voor eigen
(test)servers of om de preview 1-op-1 in Docker te draaien. Niet bedoeld voor
de Dokploy-productie (gebruik daarvoor `compose.yaml`).

```bash
./install.sh        # installeert ALLES: .env met random secrets, build, start,
                    # health-check, Paperless admin + API-token automatisch
# → http://localhost:3000  (db migreert automatisch bij eerste start)
```

Of handmatig:

```bash
cp .env.standalone.example .env   # vul POSTGRES_PASSWORD in (openssl rand -hex 24)
docker compose -f compose.standalone.yml --profile paperless up --build -d
# → http://localhost:3000  (db migreert automatisch bij eerste start)
```

Met Paperless-OCR (echte server-side herkenning i.p.v. browser-tesseract) —
`./install.sh` regelt dit volledig automatisch (admin wordt bij de eerste
start door Paperless zelf aangemaakt uit `PAPERLESS_ADMIN_*`, het script haalt
daarna via `POST /api/token/` een API-token op en zet het in `.env`). Handmatig:

```bash
docker compose -f compose.standalone.yml --profile paperless up --build -d
# admin wordt bij eerste start aangemaakt (PAPERLESS_ADMIN_USER/PASSWORD in .env);
# token ophalen: curl -s -X POST http://127.0.0.1:8000/api/token/ \
#   -H 'Content-Type: application/json' \
#   -d '{"username": "admin", "password": "<PAPERLESS_ADMIN_PASSWORD>"}'
# zet PAPERLESS_TOKEN=<token> in .env, daarna:
docker compose -f compose.standalone.yml up -d office
```

- De Paperless web-UI draait alleen op `127.0.0.1:8000` (`PAPERLESS_PORT`);
  publiek bereikbaar ⇒ eigen reverse proxy + domein + TLS.
- `PAPERLESS_OCR_LANGUAGE=nld+deu` staat standaard aan (NL- en DE-brieven);
  slechte OCR? Controleer de logs van de `paperless`-service (tesseract-taaldata).
- **Let op:** elke herkende scan-pagina komt kort in Paperless te staan met de
  tag `office-scan-tijdelijk` en wordt daarna verwijderd, tenzij de klant in de
  scanner *Bewaar in archief* kiest (zie *Tekstherkenning (scanner)*).
- Office-DB en Paperless-DB zijn aparte volumes; back-ups = `pg_dump` van beide (zie *Back-ups, herstel en terugdraaien*)
  plus `paperless_media` (de gearchiveerde documenten).
- Web/checkout blijft `OFFICE_CHECKOUT=preview` totdat je `live` + Stripe-keys zet.
- Poorten: `APP_PORT` (app), `OFFICE_DB_PORT`/`PAPERLESS_PORT` alleen localhost.

## Deelafbeeldingen (og:image)

`public/brand/office-nl.jpg` en `office-de.jpg` zijn de 1200×630-kaarten die elke
pagina als `og:image` aanbiedt. Ze zijn **gegenereerd**, niet getekend: draai
`node scripts/build-social.mjs` tegen een lokale app op `localhost:3000` (het
script weigert een andere host), bekijk het resultaat en commit beide bestanden.
Opnieuw genereren na elke wijziging in de hero, het woordmerk of de trust-bar.

Ontbreekt een van de twee, dan waarschuwt `node scripts/preflight.mjs` en faalt de
CI-stap `Browser · SEO` met de bestandsnaam en dit commando erbij.

## Uitrollen naar next.collabrains.nl

De nieuwe app draait op **next.collabrains.nl** (oude live-omgeving
`office.collabrains.nl` blijft ongemoeid/wordt gefaseerd uitgezet). Concrete
punten:

1. **DNS:** `A`/`AAAA` (of `CNAME`) `next.collabrains.nl` → de Dokploy-host.
2. **Dokploy** (project `collabrains-office`, service `office`): voeg het
   domein toe via **Domains** (Traefik + automatisch Let's Encrypt-cert),
   gericht op poort 3000.
3. **App-env:** `APP_ORIGIN=https://next.collabrains.nl` en
   `WEBAUTHN_RP_ID=next.collabrains.nl`.
   NB: passkeys zijn gebonden aan het rpId. Gebruikers registreren op
   `next.collabrains.nl` opnieuw; passkeys van `office.collabrains.nl`
   blijven daar geldig en zijn hier onbruikbaar (by design).
4. **Stripe-webhook** (zodra Stripe live gaat):
   `https://next.collabrains.nl/api/stripe/webhook`, met
   `checkout.session.completed` voor de losse briefbestelling én
   `customer.subscription.created`/`updated`/`deleted` voor Office Premium.
   Zet in Stripe ook de **Billing Portal** aan, anders kan niemand opzeggen.
5. **AI via jullie ICT:** zet in het **project-env** `AI_PROVIDER=ollama`,
   `OLLAMA_HOST=http://<netbird-ip-ict-host>:11434` (+ eventueel
   `AI_BASE_URL=http://<netbird-ip-ict-host>:11434/v1` en `OLLAMA_MODEL`).
   Geen AI-sleutel nodig voor on-prem Ollama; OpenAI is alleen de fallback.
6. **Canonical/SEO:** `siteOrigin()` valt terug op `https://next.collabrains.nl`;
   in productie stuur je hem via `APP_ORIGIN`. Alleen publieke routes staan
   in `/sitemap.xml`.
7. **Preflight:** `node scripts/preflight.mjs` → `READY`, daarna deployen
   en `/api/health` en `/admin` controleren.
8. **Paperless-OCR** (Tekst herkennen): vereist zoals hierboven beschreven
   `PAPERLESS_URL`/`PAPERLESS_TOKEN` in project-env en
   `PAPERLESS_OCR_LANGUAGE=nld+deu` op de Paperless-host.

## Deploy vanuit GitHub naar Dokploy (next.collabrains.nl)

Concrete route om de stand van **`release/next`** — de branch waar elke PR
landt — op **next.collabrains.nl** te krijgen. `office.collabrains.nl` (live)
blijft onaangeroerd. De repo bevat een werkende multi-stage Dockerfile
(`output: 'standalone'`, healthcheck op `/api/health`, migraties via
`instrumentation.ts` bij serverstart).

> **Een merge deployt niets.** Er zit geen uitrolworkflow in deze repo: alleen
> `ci.yml`. Wat er op de server staat, bepaalt de **branch in de
> Dokploy-service** plus de knop Deploy. Staat daar nog een oude
> `arena/…`-branch (zoals eerder het geval was), dan komt een merge in
> `release/next` daar nooit aan — dat is de eerste plek om te kijken als "het
> staat er wel" niet klopt.

1. **Verse database in collabrains-core** — niet de live PostAI-DB en niet de
   bestaande `office`-db: Dokploy → collabrains-core → **Create Service →
   Database → PostgreSQL 17** (bijv. `postgres-office-next`). Noteer de
   gepubliceerde host:poort en credentials.
2. **Compose-app vanuit GitHub** — Dokploy → collabrains-office (of nieuw
   project) → **Create Service → Compose**, source **GitHub**:
   - Repository `cb-dejager/CB-OFFICE`, branch **`release/next`**
     (zet dit één keer goed; een vaste arena-branch is een dood spoor — die
     wordt na de merge opgeruimd en krijgt daarna nooit meer een commit)
   - **Compose Path**: `./` — laat dit de hoofdmap van de repo. Dokploy gebruikt
     dit veld als *werkmap* (hij schrijft zijn `.env` erin), dus een pad naar
     een los bestand geeft `cannot create …/.env: Directory nonexistent`.
     De repo heeft daarom een `docker-compose.yml` die `compose.standalone.yml`
     binnenhaalt: app + Postgres in één stack, zonder dubbele waarheid.
   - Build verloopt via de repo-Dockerfile; `SKIP_DB_MIGRATIONS=1` zit hardcoded
     in de build-stage, dus de build raakt de DB niet aan
   - De services `database` (profiel `local`) en `ollama` (profiel `ai`) starten
     niet in Dokploy — alleen de `office`-service draait
3. **App → Environment** (office-specifiek):

   ```
   APP_ORIGIN=https://next.collabrains.nl
   WEBAUTHN_RP_ID=next.collabrains.nl
   DATABASE_URL=postgresql://<user>:<wachtwoord>@<host-of-netbird-ip>:<port>/office_next
   OFFICE_CHECKOUT=preview
   # Stripe. Zonder deze regels blijft /prijzen zonder bedrag en zonder
   # abonneerknop, en verbergt de onderteken-tool het tegoedpack — een geldige
   # toestand, geen fout. Zie "Office Premium (abonnement)" en "Tegoed voor pdf
   # ondertekenen (credits)" hierboven.
   STRIPE_SECRET_KEY=
   STRIPE_WEBHOOK_SECRET=
   STRIPE_PRICE_PREMIUM=price_…
   STRIPE_PRICE_CREDITS=price_…
   STRIPE_CREDITS_PER_PACK=10
   ```

   `OFFICE_CHECKOUT=preview` houdt betalingen in testmodus; pas op `live` als
   Stripe er echt geld mag aannemen. Eerste start migreert automatisch
   (advisory lock). Optioneel: `CRON_SECRET`, `ADMIN_PASSWORD` (of
   `ADMIN_PASSWORD_HASH`, aan te maken met
   `npm run admin:hash -- "<wachtwoord>"`;
   `PREVIEW_ADMIN_HASH` geldt alleen buiten `live` en wordt dan genegeerd),
   `PAPERLESS_URL`/`PAPERLESS_TOKEN` (ICT), `AI_PROVIDER=ollama` +
   `OLLAMA_HOST=http://<netbird-ict-host>:11434` (geen sleutel nodig on-prem).
   Gedeelde dienst-URL’s (zonder wachtwoorden) in project → Environment.
4. **Domein + TLS** — Compose-service → **Domains** → Host
   `next.collabrains.nl`, Path `/`, **Container Port: 3000**, Let’s Encrypt aan.
   DNS wijst al naar de Dokploy-host (85.190.100.94). Traefik termineert TLS;
   `APP_PORT` in de compose-published-port is alleen lokale toegang en mag
   bijv. 3100 worden als 3000 op de host bezet is.
5. **Deploy** — auto-deploy per push op de branch kan aan, of klik Deploy.
   Controleer daarna:
   - `https://next.collabrains.nl/api/health` → `{"ok":true}` (eerste start:
     eerst wachten op migraties)
   - `node scripts/preflight.mjs` met `APP_ORIGIN`/`WEBAUTHN_RP_ID` op
     next.collabrains.nl → `READY`
   - Stripe-webhook: `https://next.collabrains.nl/api/stripe/webhook`
   - `/prijzen` → staat er een bedrag en een knop? Zo niet: `STRIPE_PRICE_PREMIUM`
     ontbreekt (preflight waarschuwt daarover). Eén testbetaling met een
     testkaart moet eindigen op `/profiel?abonnement=actief`, waarna de
     server-OCR en `Beheer abonnement` (de portal) werken.
   - `/pdf-ondertekenen` → onderteken één pdf en kijk of de teller van 3 naar 2
     gaat en het bestand een voetregel heeft. Staat er geen tegoedknop, dan
     ontbreekt `STRIPE_PRICE_CREDITS`; na een testbetaling moet je op
     `/pdf-ondertekenen?tegoed=actief` terugkomen met een saldo.
6. **Daarna** — de service deployt elke push naar `release/next` opnieuw, dus
   een merge is vanaf dat moment de uitrol. Let op: een nieuwe env-variabele
   (zoals `STRIPE_PRICE_PREMIUM`) werkt pas na een redeploy. Passkeys binden aan
   `next.collabrains.nl` (rpId); `DEUTSCHE_POST_PARTNERSHIP_CONFIRMED=true`
   alleen als ICT de partnership bevestigt.

## Back-ups, herstel en terugdraaien

De Office-app zelf is stateless: alles wat je niet kunt terughalen zit in twee databases en één
mediabundle. Deze paragraaf is de reden dat de README naar dit bestand verwijst.

### Wat je back-upt

| Wat | Waar (standalone compose) | Waarom |
| --- | --- | --- |
| Office-database | volume `collabrains-office-standalone-pg`, db `collabrains_office`, user `office` | accounts, passkeys, brieven, bestellingen, `archive_uploads` |
| Paperless-database | volume `collabrains-office-standalone-paperless-pg`, db `paperless` | documentmetadata, tags per gebruiker, taakgeschiedenis |
| Paperless-bestanden | volumes `...-paperless-media` en `...-paperless-data` | originelen, archief-PDF's, zoekindex |
| `.env` en geheimen | buiten de repo (wachtwoordmanager) | `DATABASE_URL`, `STRIPE_SECRET_KEY`, `PAPERLESS_TOKEN`, `BRAINI_RELAY_TOKEN`, `ADMIN_PASSWORD_HASH` |

Office- en Paperless-database horen **bij dezelfde back-up** te horen: `archive_uploads` en de
archiefpagina verwijzen naar Paperless-document-id's, en een oude id bij een nieuwere Paperless
wijst naar een ander document.

```bash
# 1 · Office-database (logische dump; consistent zonder de app te stoppen)
docker compose -f compose.standalone.yml exec -T db \
  pg_dump -U office -d collabrains_office -Fc > "office-$(date +%F).dump"

# 2 · Paperless-database
docker compose -f compose.standalone.yml exec -T paperless-db \
  pg_dump -U "${PAPERLESS_DB_USER:-paperless}" -d "${PAPERLESS_DB_NAME:-paperless}" -Fc \
  > "paperless-$(date +%F).dump"

# 3 · Paperless-media en -data
for vol in paperless-media paperless-data; do
  docker run --rm -v "collabrains-office-standalone-${vol}:/data:ro" -v "$PWD:/backup" alpine \
    tar czf "/backup/${vol}-$(date +%F).tar.gz" -C /data .
done
```

Op Dokploy beheer je de PostgreSQL-back-up in de Dokploy-UI; neem daarnaast dezelfde `pg_dump`
op in een cron en bewaar de bestanden buiten de host. Versleutel ze (`age` of `gpg`) — een dump
bevat adressen, IBAN's en geboortedata — en kies een bewaartermijn die bij je privacyverklaring past.

Controleer elke maand dat een back-up echt terug te zetten is:

```bash
# herstel-dril op een wegwerpvolume: nooit tegen de productievolume testen
docker volume create office_restore_drill
docker run --rm -v office_restore_drill:/var/lib/postgresql/data -e POSTGRES_PASSWORD=drill \
  -d --name office_drill postgres:17-alpine
docker cp office-2026-12-30.dump office_drill:/tmp/office.dump
docker exec office_drill pg_restore -U postgres -d postgres --clean --if-exists \
  --no-owner --no-privileges /tmp/office.dump
docker exec office_drill psql -U postgres -d postgres -c '\dt'   # 17 tabellen na 0004
docker rm -f office_drill && docker volume rm office_restore_drill
```

Echte restore: stop `office`, zet de dump terug in de bestaande database (of een nieuw volume),
start `office` weer en controleer `/api/health` (`{"ok":true}`) en één bekend brief-id. De app
draait de migraties zelf bij het starten; zet Paperless pas terug als de bijbehorende dump van
hetzelfde moment komt.

### Terugdraaien na een mislukte deploy

Neem vóór elke deploy met een nieuwe migratie een dump (zie hierboven). Daarna geldt:

1. **Alleen app-code fout, migratie additief** (kolom/tabel erbij, niets weg) → vorige image of
   commit redeployen; de database mag blijven staan. Dit is het normale geval: alle migraties in
   `drizzle/` zijn tot nu toe additief.
2. **Migratie heeft iets weggegooid of hernoemd** → niet terugdraaien maar vooruit repareren. Een
   oude app tegen een nieuwe database geeft stille fouten, en `git revert` zet de data niet terug.
   Herstel de dump van vóór de deploy en rol daarna de fix uit.
3. **Data beschadigd zonder duidelijke oorzaak** → eerst de laatste dump controleren met de
   herstel-dril, dan pas iets in productie aanraken.

Een rollback is pas klaar als `/api/health` groen is, een login met passkey lukt en het archief
één document toont. Noteer in het deploy-logboek welke versie er nu draait en welke dump erbij hoort.

## Checklist livegang

1. Core-project staat; alle DB’s hebben backups + een geslaagde restore-dril (zie *Back-ups, herstel en terugdraaien*).
2. `DATABASE_URL` in office-app wijst naar de core-DB (niet localhost).
3. Project-env bevat gedeelde dienst-URL’s met NetBird-IP’s (geen wachtwoorden).
4. `node scripts/preflight.mjs` → `READY` (of bewust geaccepteerde waarschuwingen).
5. Domein → office:3000, HTTPS, Stripe-webhook, `OFFICE_CHECKOUT=test` eerst.
6. **Mailafzender:** stuur één testbestelling en controleer dat de mail van
   "Braini van CollaBrains" (`support@collabrains.nl`) komt, dat antwoorden bij
   support@ landen, en dat SPF, DKIM en DMARC voor dat adres groen zijn
   (`dig txt collabrains.nl`, `dig txt _dmarc.collabrains.nl`, of de
   "authenticatie"-regel in de headers van de ontvangen mail). Pas daarna
   `MAIL_FROM=braini@collabrains.nl` als die mailbox klaar is.
7. Rollback-pad: vorige commit redeployen; migraties additive.
