# CollaBrains Office

Tweetalige (NL/DE) fullstack briefstudio voor Nederland en Duitsland. Next.js App Router, PostgreSQL/Drizzle en een originele realtime WebGL-globe op de landing en passkey-login.

> **Eigen Office-omgeving.** Dit is niet de live PostAI-codebase. Gebruik uitsluitend een aparte database. Lees [vrijgave, migratiegrenzen en kanalen](docs/office-release-nl.md) voordat je een branch of deployment maakt.

## Wat erin zit

- Braini in de hulpchat, Briefstudio en tweetalige betaal- en verzendmails. Korte hulp blijft lokaal, een AI-brief vereist een apart verzoek.
- `/scanner`: gratis, tot 10 pagina’s in één sessie, camera of bestanden, automatische randdetectie, perspectiefcorrectie, draaien, bijsnijden, kleurfilters, herschikken, delen, pdf en tekstherkenning in de browser. Met Office Premium herkennen wij de tekst op onze server en bewaar je scans in je archief (`/prijzen`).
- `/pdf-ondertekenen`: handtekening op een pdf zetten en direct downloaden, zonder upload — drie keer gratis, daarna nog drie met een account, en verder met een tegoed of Office Premium (onbeperkt). De tekst in de pdf blijft selecteerbaar (`pdf-lib`).
- **Elk poststuk krijgt een eigen barcode** (`CB` + jaar + volgnummer + controleletter) die als QR in het adresvenster van de brief staat. Bij de overgang naar betaald vraagt Office het verzendlabel op bij Sendcloud of de Deutsche Post Partner-API; zonder sleutels drukken we ons eigen A6-label met dezelfde QR. Zie [docs/DEPLOY.md](docs/DEPLOY.md#barcode-en-verzendlabel-per-poststuk).
- **Prijs per pagina:** één tarieftabel in `src/lib/pricing.ts` (basis tot twee pagina's, bedrag per extra pagina), en de betaalde brief gaat automatisch naar het persoonlijke archief van de afzender.
- Verzendteller met alleen betaalde, afgegeven live orders. Eén vrijwillige score per bestelling. Geen vooringevulde recensies.
- Dubbele taalvarianten, canonieke URL’s, robots, sitemap en deelafbeeldingen.

- Cinematische 3D-globe met eigen GLSL-shaders, procedurele continentdata, netwerk- en lichtpulsen, sleepinteractie, adaptieve resolutie, scroll-choreografie en een 2D-canvasfallback.
- **Uitsluitend passkeys voor gebruikersaccounts.** Terugkerende gebruikers loggen in zonder gebruikersnaam via discoverable WebAuthn-credentials. Nieuwe gebruikers geven eenmalig naam en e-mail op en maken daarna een passkey. Er is geen wachtwoord- of gedeelde-demo-login.
- Passkey-beheer onder Mijn gegevens: extra apparaten koppelen, synchronisatiestatus en laatste gebruik bekijken en credentials intrekken. De laatste passkey kan nooit worden verwijderd.
- Briefstudio met AI-aansluiting (actief met OpenAI of lokale Ollama; zie `AI_PROVIDER`), scan/upload, sjablonen, A4-preview, handtekening, versiehistoriek en pdf-export.
- Profielen, contacten, deadlines, bestellingen, betaling via Stripe wanneer geconfigureerd, printkamer en tracking.
- PostgreSQL-persistentie voor documenten, orders, sessies, passkeys en eenmalige WebAuthn-challenges.

## Snel starten met Docker (lokaal)

1. Kopieer `.env.example` naar `.env`.
2. Zet voor lokaal gebruik `APP_ORIGIN=http://localhost:3000` en `WEBAUTHN_RP_ID=localhost`; `DATABASE_URL` hoeft niet (lokaal wordt `POSTGRES_PASSWORD` gebruikt).
3. Start de volledige stack (database + app):

```bash
docker compose --profile local up --build
```

Alles-in-één op één host (app + db + Paperless-OCR, automatisch token):
`./install.sh` — of handmatig: `cp .env.standalone.example .env && docker compose -f compose.standalone.yml up --build -d`
(zie [docs/DEPLOY.md](docs/DEPLOY.md#standalone-alles-op-één-host-geen-dokploy)).

Controleer de instellingen en database vóór elke deploy:

```bash
node scripts/preflight.mjs
```

Het script meldt ontbrekende of verkeerde `APP_ORIGIN`/`WEBAUTHN_RP_ID`-waarden, Stripe- en SMTP-configuratie, onjuiste telefoonnummers, ontbrekende assets en een database van een andere toepassing. Het controleert ook of een `DATABASE_URL` naar een externe host TLS gebruikt (`sslmode=require|verify-full`) en of elke in `.env.example` gedocumenteerde variabele daadwerkelijk via `compose.yaml` in de container belandt. Het geeft exitcode 1 bij echte fouten; waarschuwingen blokkeren een deploy niet. Open daarna `http://localhost:3000`. De app wacht op een gezonde database en voert de Drizzle-migraties uit `drizzle/` automatisch uit. Een PostgreSQL advisory lock voorkomt parallelle migraties bij meerdere replicas.

## Lokaal ontwikkelen

Vereist Node.js 22 en PostgreSQL.

```bash
npm ci
cp .env.example .env
npx drizzle-kit migrate --config drizzle.config.json
npm run dev
```

Bijdragen: zie `CONTRIBUTING.md` (werkwijze, tests, migraties). Een beveiligingsprobleem meld je
volgens `SECURITY.md`, niet als publieke issue. De licentie staat in `LICENSE` (propriëtair).

Controle voor een pull request (dezelfde volgorde als `.github/workflows/ci.yml`):

```bash
npm run lint
npx next typegen
npm exec tsc -- --noEmit --pretty false
npm test
npm run build
```

`npm run check` voert lint, typecontrole en de unittests uit (geen build); back-up, herstel en
terugdraaien staan in `docs/DEPLOY.md`; CI draait altijd de volledige lijst, plus `verify-mails`, `verify-shipping`, `npm run test:db` en de browserscripts hieronder. Elk browserscript is één CI-stap, zodat een gebroken sitemap niet verbergt dat de klantreis stuk is.

De unittests staan in `tests/` (vitest, geen database nodig) en dekken de regels die geld, post en AI-uitvoer bepalen: `checkoutMode`/`providerFlags`, `customerOrder` (het weghalen van sessie en requestKey), `printWarnings`/`postcode`/`trackingLink`, de AI-sanitizer, passthrough van passkey- en inboxvalidatie, de tarief-/datalimieten en de veldplaceholders. `npm run test:watch` houdt ze tijdens het werk groen.

Dezelfde regels, maar dan tegen een echte database, staan in `tests/db/` (bestelreservering, betaalreconciliatie, WebAuthn-challenges). Die tests migreren en legen tabellen, dus ze weigeren te draaien tegen alles wat geen lokale database is met een naam die eindigt op `_test`:

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/office_it_test npm run test:db
```

Bestaat die database nog niet, dan maakt de harness hem aan en past hij de migraties toe. `npm test` slaat `tests/db/` bewust over, zodat de snelle suite geen database nodig heeft; in CI draait `npm run test:db` als aparte stap tegen `office_it_test`.

Na de build, op een **lege lokale testdatabase** waarvan de naam eindigt op `_test`, test `DATABASE_URL=<lokale_test_url> npx tsx scripts/verify-shipping.ts` de migraties, teller, beoordelingen, autorisatie en optionele Braini-relay met een tijdelijke standalone server. `npx tsx scripts/verify-mails.ts` controleert vier mails zonder SMTP.

Met een draaiende lokale test-app kun je de klantreis, toegankelijkheid, scan en WebAuthn-flow testen:

```bash
npx playwright install --with-deps chromium --only-shell
node scripts/verify-customer.mjs   # Braini chat -> local draft -> studio
node scripts/verify-seo.mjs        # hreflang, JSON-LD, sitemap, share cards, language switch
node scripts/verify-layout.mjs     # 320px to 1440px, nothing spills out of the viewport
node scripts/verify-a11y.mjs       # axe on home, chat, scanner, login, studio
node scripts/verify-globe.mjs      # globe poster, 2D fallback, still toggle
node scripts/verify-scanner.mjs
node scripts/verify-preview.mjs
```

De deelafbeeldingen `public/brand/office-nl.jpg` en `office-de.jpg` (1200×630, gebruikt als `og:image`) zijn gegenereerd met `node scripts/build-social.mjs` tegen een lokale app op `localhost:3000`; draai dat opnieuw na een wijziging in de hero of het merk en commit beide bestanden. Ontbreekt een van de twee, dan waarschuwt `preflight` en faalt `verify-seo`.

Gebruik lokaal `http://localhost:3000` en niet `127.0.0.1`: Chromium accepteert geen IP-adres als WebAuthn RP ID. De scriptresultaten en screenshots komen in `test-results/`.

## Dokploy via GitHub

1. Push deze repository naar GitHub en maak in Dokploy een **Compose**-applicatie vanuit die repository. `compose.yaml` en de multi-stage `Dockerfile` staan in de root.
2. Databases wonen in een apart **`collabrains-core`**-project: daar maak je per dienst een Dokploy-beheerde PostgreSQL 17 aan (Office, Paperless, en Stalwart-DB als je die gebruikt). Office koppelt met de connection-string als `DATABASE_URL` in de **app**-environment — zie [docs/DEPLOY.md](docs/DEPLOY.md).
3. Zet de projectbrede variabelen **één keer** in **Dokploy → Project → Environment** van het Office-project — gedeelde **dienst**-URL’s (geen wachtwoorden). Draaien Paperless/Authelia/Stalwart/Ollama op een andere Dokploy-host? Gebruik hun NetBird-privé-IP's. Zie `.env.example` (sectie “Gedeeld / Dokploy-projectbreed”) en [docs/DEPLOY.md](docs/DEPLOY.md) voor de volledige uitleg:
   - `AUTHELIA_URL`, `STALWART_URL`, `NETBIRD_*`, `PAPERLESS_URL`/`PAPERLESS_TOKEN`, `SMTP_*`/`MAIL_FROM` en `AI_*` (OpenAI of Ollama).
4. Zet de Office-specifieke variabelen in de app-environment:
   - `APP_ORIGIN`: de exacte publieke URL, bijvoorbeeld `https://next.collabrains.nl` (zonder slash aan het einde);
   - `WEBAUTHN_RP_ID`: de stabiele hostnaam, bijvoorbeeld `next.collabrains.nl`.
5. Koppel het domein aan de `office`-service op containerpoort `3000` en activeer HTTPS in Dokploy/Traefik.
6. Deploy. Office controleert zelf `/api/health`; migraties draaien bij de start. Zie [docs/DEPLOY.md](docs/DEPLOY.md) voor NetBird, Postgres-backups en rollback.

Optioneel: lokale AI zonder cloud-sleutel via `docker compose --profile local --profile ai up --build` en `AI_PROVIDER=ollama` (zie [docs/DEPLOY.md](docs/DEPLOY.md)).

**Belangrijk voor passkeys:** productie vereist HTTPS. `APP_ORIGIN` moet exact overeenkomen met de browser-origin en `WEBAUTHN_RP_ID` moet het huidige domein of een geldig parent-domein zijn. Wijzig de RP ID na livegang niet; bestaande passkeys zijn daar cryptografisch aan gekoppeld. Er wordt bewust geen onveilige wachtwoordfallback aangeboden.

### Optionele integraties

De kern en gratis pdf-studio werken zonder externe sleutels. Vul alleen in wat je gebruikt:

- `AI_PROVIDER=openai` met `AI_API_KEY` (en optioneel `AI_MODEL`) voor echte AI-generatie, of `AI_PROVIDER=ollama` (+ `OLLAMA_HOST`/`AI_BASE_URL` en `AI_MODEL`) voor een lokaal model; `OPENAI_API_KEY`/`OPENAI_MODEL` blijven werken als `AI_*` leeg is;
- `PAPERLESS_URL` + `PAPERLESS_TOKEN` voor het persoonlijke archief (scans en de pdf van een betaalde brief);
- `SENDCLOUD_PUBLIC_KEY` + `SENDCLOUD_SECRET_KEY` + `SENDCLOUD_SHIPMENT_ID`, of `DP_PARTNER_URL` + `DP_PARTNER_KEY` (+ `DP_PARTNER_PRODUCT`) voor echte verzendlabels; laat je ze leeg, dan gebruikt Office zijn eigen barcode en label (`SHIPPING_PROVIDER=internal`);
- `AUTHELIA_URL` en `NETBIRD_*` voor de projectbrede toegangscontrole/privé-mesh (app-login blijft passkey-only);
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` en `OFFICE_CHECKOUT=test|live` voor betaalde fulfilment;
- `SMTP_HOST`, `SMTP_PORT`, eventueel `SMTP_USER`/`SMTP_PASS` en `MAIL_FROM` voor ordermails;
- `OFFICE_PHONE`, `OFFICE_WHATSAPP` en optioneel `BRAINI_RELAY_TOKEN` voor de voorbereide kanalen;
- `ADMIN_PASSWORD` voor de aparte operationele printkamer;
- `CRON_SECRET` voor de ordermail-cron.

Laat `OFFICE_CHECKOUT=preview` staan totdat betaling, webhooks en fulfilment volledig zijn getest. Preview-orders worden nooit als echte post verzonden.

## Passkey-beveiliging

- Challenges staan server-side in PostgreSQL, verlopen na vijf minuten en worden atomair verwijderd zodra ze gebruikt worden.
- Registratie en login verifiëren challenge, origin, RP ID, authenticator-response en user verification met SimpleWebAuthn.
- Alleen credential-ID, publieke sleutel, transports, counter en back-upstatus worden opgeslagen. Biometrie en private keys blijven op het apparaat/in de passkey-provider.
- De signature counter wordt na elke geldige login bijgewerkt. Sessietokens liggen gehasht in de database en in een HttpOnly-cookie.
- De oude endpoints `/api/auth/login` en `/api/auth/register` retourneren `410 Gone`; ze vormen geen alternatieve ingang.

## Projectstructuur

- `src/globe/`: originele Three.js-engine, shaders en continentprojectie.
- `src/components/CinematicGlobe.tsx`: gedeelde landing/auth-scène met motion- en scrollbesturing.
- `src/app/api/auth/passkey/`: de vier WebAuthn-ceremonies.
- `src/lib/passkey-client.ts`: browserclient voor login, registratie en concept bewaren.
- `src/db/schema.ts` en `drizzle/`: datamodel en reproduceerbare migraties.
- `src/instrumentation.ts`: gelockte migraties bij applicatiestart.
- `src/components/UI.tsx` + `src/components/ui.css`: gedeelde UI-primitives; tokens staan in `src/app/globals.css`.
- `docs/DESIGN.md`: de designtaal (tokens, componenten, animaties, regels) met live voorbeeld onder `/design`.
- `docs/DEPLOY.md`: Dokploy-architectuur (managed Postgres, NetBird-peers, project-env) met deploy-stappen en checklist.
