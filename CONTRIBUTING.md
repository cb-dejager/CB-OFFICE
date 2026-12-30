# Bijdragen

Dit is de Office-app (Next.js 16 + PostgreSQL/Drizzle). De snelle controle hieronder is
dezelfde volgorde als `.github/workflows/ci.yml`; draai hem voordat je een pull request
opent.

## Eenmalig instellen

```bash
npm ci
cp .env.example .env            # vul minimaal DATABASE_URL, APP_ORIGIN, WEBAUTHN_RP_ID
npx drizzle-kit migrate --config drizzle.config.json
npm run dev
```

Node 22 en een lokale PostgreSQL. Gebruik lokaal `http://localhost:3000` en niet
`127.0.0.1`: Chromium accepteert geen IP-adres als WebAuthn RP ID.

## Voor elke pull request

```bash
npm run lint
npx next typegen
npx tsc --noEmit --pretty false
npm test                        # 79 unittests, geen database nodig
npm run build
```

`npm run check` doet lint + typecontrole + de unittests in één keer.

### Databasetests

`tests/db/` test de geldpaden tegen een echte database (bestelreservering,
betaalreconciliatie, WebAuthn-challenges, archief-dedupe). De suite migreert en
leegt tabellen, dus hij weigert alles wat geen **lokale** database is met een naam
die eindigt op `_test`, én de database die je `.env.local` voor de app gebruikt:

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/office_it_test npm run test:db
```

Bestaat die database nog niet, dan maakt de harness hem aan en past de migraties toe.

### Browsertests

De zeven scripts in `scripts/verify-*.mjs` draaien tegen een gebouwde app op
`localhost:3000` (start `.next/standalone/server.js`, of `npm run dev`). Elk script is
één CI-stap, zodat een gebrek in de sitemap niet verbergt dat de klantreis stuk is.

```bash
npx playwright install --with-deps chromium --only-shell
node scripts/verify-customer.mjs   # Braini-chat → concept → studio
node scripts/verify-seo.mjs        # hreflang, JSON-LD, sitemap, deelkaarten, taalschakel
node scripts/verify-layout.mjs     # 320px–1440px
node scripts/verify-a11y.mjs       # axe op home, chat, scanner, login, studio
node scripts/verify-globe.mjs      # globe-poster, 2D-fallback, stilstaand
node scripts/verify-scanner.mjs
node scripts/verify-preview.mjs
```

## Afspraken

- **Migraties** horen in `drizzle/` via `npx drizzle-kit generate`; geen `push` op
  productie. Houd ze additief (kolom of tabel erbij) — zie *Back-ups, herstel en
  terugdraaien* in `docs/DEPLOY.md` voor waarom dat het verschil maakt bij een rollback.
- **Geheimen** nooit committen. `.env.example` beschrijft de variabele, `preflight`
  controleert of hij is doorgekoppeld.
- **Gegenereerde bestanden** die je wél commit: `public/brand/office-{nl,de}.jpg`
  (`node scripts/build-social.mjs`). Gegenereerde build-uitvoer niet.
- **Tests** horen bij de fix. Faalt een test omdat de verwachting fout was, pas de test
  aan met een uitleg waarom; faalt hij omdat de app fout was, pas de app aan.
- **Commit-berichten** in de stijl die het bestand al gebruikt: `fix(scope): …`,
  `test: …`, `docs: …`, met in de body het probleem, de afweging en wat je hebt
  gecontroleerd (inclusief wat je níet hebt kunnen draaien).
- **Dutch** where the app, docs and comments are Dutch; keep the domain vocabulary
  (brief, kenmerk, sjabloon, archief) consistent.

## Waar wat staat

| Pad | Wat |
| --- | --- |
| `src/app/` | routes en pagina's (App Router) |
| `src/components/` | UI, inclusief `Landing.tsx` en de scanner |
| `src/lib/` | domeinlogica: `order-store`, `payments`, `paperless`/`archive`, `limits`, `webauthn` |
| `src/db/schema.ts` + `drizzle/` | schema en migraties |
| `tests/` | unittests (offline) |
| `tests/db/` | databasetests (`npm run test:db`) |
| `scripts/` | preflight, `verify-*`, generators |
| `docs/` | `DEPLOY.md` (incl. back-up/rollback), `DESIGN.md`, release-aantekeningen |

Een beveiligingsprobleem meld je via `SECURITY.md`, niet als publieke issue.
