# collabrains-core — raw Dokploy Compose (stap-voor-stap)

Dit pakket zet **alle databases + Authelia + Stalwart** neer als één raw
Dokploy-Compose-service in het project **`collabrains-core`**. De Office-app
staat hier bewust NIET in: die blijft een repo-Compose-app in
`collabrains-office` (Dokploy cloned de repo en bouwt de Dockerfile — raw
heeft geen build-context).

```
docs/core/
├── docker-compose.core.yml         ← plak in Dokploy → Compose → Raw
├── authelia-configuration.yml.example
├── authelia-users_database.yml.example
└── README.md                       ← dit bestand
```

## 1 · Host voorbereiden (eenmalig)

```bash
sudo mkdir -p /opt/collabrains/{authelia,stalwart}
sudo chown -R 1000:1000 /opt/collabrains   # Authelia draait als 1000:1000

# Authelia-secrets (3×):
for k in session_secret jwt_secret encryption_key; do
  openssl rand -hex 48 > /opt/collabrains/authelia/.${k}
done
```

Zet `authelia-configuration.yml.example` als `/opt/collabrains/authelia/configuration.yml`
(`chmod 600`), vervang de drie `PLAK_HIER_*`-blokken door de inhoud van de
`.session_secret`/`.jwt_secret`/`encryption_key`-bestanden, en pas `domain`,
`authelia_url` en de access-control-regels aan. Maak daarnaast
`users_database.yml` vanuit het voorbeeld; hash per user met:

```bash
docker run --rm authelia/authelia:4.38 authelia crypto hash generate argon2 --password 'GEHEIM'
```

Stalwart: zet de config op `/opt/collabrains/stalwart` met de officiële
Stalwart-setup (zie de Stalwart-documentatie van jouw tag; `stalwart-mail`
 heeft een init/setup waarmee je een configuratie en domein aanmaakt).
Geef de Postgres-store op als `postgresql://stalwart:<POSTGRES_STALWART_PASSWORD>@postgres-stalwart:5432/stalwart`
(host = de service-naam in deze compose, poort = 5432 — geen publicatie nodig).
`chmod 600` het configbestand (het bevat het DB-wachtwoord).

## 2 · Dokploy: raw Compose-service aanmaken

1. Project **collabrains-core** → **Create Service → Compose** → **Raw** (YAML-editor).
2. Plak de inhoud van `docker-compose.core.yml` in de editor.
3. **Environment**-tabblad invullen (komt als `.env` in de compose-directory; `${VAR}`-substitutie werkt):

   ```
   TZ=Europe/Amsterdam
   POSTGRES_OFFICE_PASSWORD=<openssl rand -hex 24>
   POSTGRES_PAPERLESS_PASSWORD=<openssl rand -hex 24>
   POSTGRES_STALWART_PASSWORD=<openssl rand -hex 24>
   # optioneel: OFFICE_DB_PORT=5432  PAPERLESS_DB_PORT=5433  STALWART_DB_PORT=5434
   # optioneel: AUTHELIA_PORT=9091
   ```

   (Wachtwoorden horen hier en nergens anders; Office krijgt alleen de
   `DATABASE_URL` via zíjn eigen APP-env. Dode kopie vermijden: hergebruik niet
   het `.env.example` uit de repo — dat is voor de office-app.)
4. Deploy. Controleer: `docker ps` (alle 5 healthy), dan logs van `stalwart` en `authelia`.

## 3 · Daarna verbinden (zie docs/DEPLOY.md voor het geheel)

- **Office** (collabrains-office, APP-env):
  `DATABASE_URL=postgresql://office:<POSTGRES_OFFICE_PASSWORD>@<host-of-netbird-ip>:5432/office`
  en de gedeelde URL's (`STALWART_URL`, `PAPERLESS_URL`, `AUTHELIA_URL`) in het
  project-env van de Office-service. Cross-host: NetBird-privé-IP, nooit bare containernaam.
- **Paperless** (collabrains-infra): `PAPERLESS_DBHOST/PORT/USER/PASSWORD` → `postgres-paperless`.
- **Webmail + printruimte**: webmail (SOGo/SnappyMail) naar `imap://stalwart:993` en
  `https://mail.collabrains.nl` → Dokploy-domein op de `stalwart`-service (poort 8080),
  of voeg in Dokploy een Domain toe aan die compose-service (Traefik regelt TLS).
  Authelia inzetten als forward-auth op `print.collabrains.nl` (groep `printroom`).
- **Mail-uitgifte**: host moet poort 25/465/587 publiek aanbieden, met MX/SPF/DKIM/DMARC
  op het maildomein. Veel hostingproviders blokkeren uitgaand :25 — check dat eerst.

## 4 · Wat dit bestand NIET doet (bewust)

- Geen image-build (raw heeft geen build-context) → Office zit er niet in.
- Geen Traefik-labels in de YAML; Dokploy regelt web-TLS via **Domains** op de service.
- Geen monitoring/backups — richt pg_dump/restic-backups in op de drie volumes
  (`collabrains-core-*-pg`) en test een restore vóór livegang.

## 5 · Controleren na deploy

```bash
docker ps --filter name=collabrains-core
docker logs collabrains-core-postgres-office-1 --tail 50   # "database system is ready"
docker logs collabrains-core-authelia-1 --tail 50          # geen panics; /api/health = 200
docker logs collabrains-core-stalwart-1 --tail 50
```
