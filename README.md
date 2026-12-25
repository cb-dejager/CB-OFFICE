# CollaBrains Office

Tweetalige (NL/DE) fullstack briefstudio voor Nederland en Duitsland. Next.js App Router, PostgreSQL/Drizzle en een originele realtime WebGL-globe op de landing en passkey-login.

> **Eigen Office-omgeving.** Dit is niet de live PostAI-codebase. Gebruik uitsluitend een aparte database. Lees [vrijgave, migratiegrenzen en kanalen](docs/office-release-nl.md) voordat je een branch of deployment maakt.

## Wat erin zit

- Braini in de hulpchat, Briefstudio en tweetalige betaal- en verzendmails. Korte hulp blijft lokaal, een AI-brief vereist een apart verzoek.
- `/scanner`: tot 10 pagina’s in één sessie, camera of bestanden, automatische randdetectie, perspectiefcorrectie, kleurfilters, herschikken, delen, pdf en lokale tekstherkenning.
- Verzendteller met alleen betaalde, afgegeven live orders. Eén vrijwillige score per bestelling. Geen vooringevulde recensies.
- Dubbele taalvarianten, canonieke URL’s, robots, sitemap en deelafbeeldingen.

- Cinematische 3D-globe met eigen GLSL-shaders, procedurele continentdata, netwerk- en lichtpulsen, sleepinteractie, adaptieve resolutie, scroll-choreografie en een 2D-canvasfallback.
- **Uitsluitend passkeys voor gebruikersaccounts.** Terugkerende gebruikers loggen in zonder gebruikersnaam via discoverable WebAuthn-credentials. Nieuwe gebruikers geven eenmalig naam en e-mail op en maken daarna een passkey. Er is geen wachtwoord- of gedeelde-demo-login.
- Passkey-beheer onder Mijn gegevens: extra apparaten koppelen, synchronisatiestatus en laatste gebruik bekijken en credentials intrekken. De laatste passkey kan nooit worden verwijderd.
- Briefstudio met AI-aansluiting (alleen actief met een eigen OpenAI-sleutel), scan/upload, sjablonen, A4-preview, handtekening, versiehistoriek en pdf-export.
- Profielen, contacten, deadlines, bestellingen, betaling via Stripe wanneer geconfigureerd, printkamer en tracking.
- PostgreSQL-persistentie voor documenten, orders, sessies, passkeys en eenmalige WebAuthn-challenges.

## Snel starten met Docker

1. Kopieer `.env.example` naar `.env` en kies een lange willekeurige `POSTGRES_PASSWORD`.
2. Zet voor lokaal gebruik `APP_ORIGIN=http://localhost:3000` en `WEBAUTHN_RP_ID=localhost`.
3. Start de stack:

```bash
docker compose up --build
```

Controleer de instellingen en database vóór elke deploy:

```bash
node scripts/preflight.mjs
```

Het script meldt ontbrekende of verkeerde `APP_ORIGIN`/`WEBAUTHN_RP_ID`-waarden, Stripe- en SMTP-configuratie, onjuiste telefoonnummers, ontbrekende assets en een database van een andere toepassing. Het geeft exitcode 1 bij echte fouten; waarschuwingen blokkeren een deploy niet. Open daarna `http://localhost:3000`. De app wacht op een gezonde database en voert de Drizzle-migraties uit `drizzle/` automatisch uit. Een PostgreSQL advisory lock voorkomt parallelle migraties bij meerdere replicas.

## Lokaal ontwikkelen

Vereist Node.js 22 en PostgreSQL.

```bash
npm ci
cp .env.example .env
npx drizzle-kit migrate --config drizzle.config.json
npm run dev
```

Controle voor een pull request:

```bash
npx next typegen
npm exec tsc -- --noEmit --pretty false
npm run build
```

Na de build, op een **lege lokale testdatabase** waarvan de naam eindigt op `_test`, test `DATABASE_URL=<lokale_test_url> npx tsx scripts/verify-shipping.ts` de migraties, teller, beoordelingen, autorisatie en optionele Braini-relay met een tijdelijke standalone server. `npx tsx scripts/verify-mails.ts` controleert vier mails zonder SMTP.

Met een draaiende lokale test-app kun je de klantreis, toegankelijkheid, scan en WebAuthn-flow testen:

```bash
npx playwright install --with-deps chromium --only-shell
node scripts/verify-customer.mjs
node scripts/verify-scanner.mjs
node scripts/verify-preview.mjs
```

Gebruik lokaal `http://localhost:3000` en niet `127.0.0.1`: Chromium accepteert geen IP-adres als WebAuthn RP ID. De scriptresultaten en screenshots komen in `test-results/`.

## Dokploy via GitHub

1. Push deze repository naar GitHub en maak in Dokploy een **Compose**-applicatie vanuit die repository. `compose.yaml` en de multi-stage `Dockerfile` staan in de root.
2. Zet minimaal deze environmentvariabelen in Dokploy:
   - `POSTGRES_PASSWORD`: een gegenereerd, sterk databasesecret;
   - `APP_ORIGIN`: de exacte publieke URL, bijvoorbeeld `https://office.jouwdomein.nl` (zonder slash aan het einde);
   - `WEBAUTHN_RP_ID`: de stabiele hostnaam, bijvoorbeeld `office.jouwdomein.nl`.
3. Koppel het domein aan de `office`-service op containerpoort `3000` en activeer HTTPS in Dokploy/Traefik.
4. Deploy. De healthchecks gebruiken `pg_isready` en `/api/health`; de database blijft in het named volume `office_postgres` staan.

**Belangrijk voor passkeys:** productie vereist HTTPS. `APP_ORIGIN` moet exact overeenkomen met de browser-origin en `WEBAUTHN_RP_ID` moet het huidige domein of een geldig parent-domein zijn. Wijzig de RP ID na livegang niet; bestaande passkeys zijn daar cryptografisch aan gekoppeld. Er wordt bewust geen onveilige wachtwoordfallback aangeboden.

### Optionele integraties

De kern en gratis pdf-studio werken zonder externe sleutels. Vul alleen in wat je gebruikt:

- `OPENAI_API_KEY` voor echte AI-generatie;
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
