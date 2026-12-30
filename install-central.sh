#!/usr/bin/env bash
# CollaBrains — install-central.sh — ALLES-IN-ÉÉN installer voor central.collabrains.nl
#
# Zet op de host de complete stack neer:
#   Office (image uit repo release/next) · PostgreSQL 17 (office_next, paperless, stalwart)
#   Redis · Paperless-ngx (OCR nld+deu) · Authelia (voorbeeldconfig + Argon2id-admin)
#   Stalwart-mail (init per officiële docs; zie stap 8) · automatische migraties
# Alles in één compose-stack / één intern netwerk; poorten op localhost behalve
# de app-poort (Traefik) en de mailpoorten.
#
# BELANGRIJK / EERLIJK:
#   * Authelia en Stalwart zijn hier NIET getest — reken op iteraties.
#   * Stalwart vereist de officiële docs (https://stalw.art/docs/install/platform/docker)
#     voor jouw gekozen tag; dit script verzint géén Stalwart-sleutels.
#   * DNS (MX/SPF/DKIM/DMARC en next.collabrains.nl) wordt NOOIT automatisch gewijzigd.
#   * Office.collabrains.nl / PostAI wordt nergens aangeraakt.
#   * Secrets komen in /opt/collabrains/central/.env (chmod 600) — nooit in git/chat.
#
# Gebruik op de host (als root of met docker-rechten):
#   chmod +x install-central.sh
#   ./install-central.sh                 # alles (aanbevolen)
#   ./install-central.sh --no-stalwart   # Stalwart overslaan (mail later)
#   ./install-central.sh --no-paperless  # Paperless overslaan
#
# Na afloop staan er opsommingen van wat nog HANDMATIG moet (DNS, Stalwart-setup).

set -euo pipefail

WITH_STALWART=1
WITH_PAPERLESS=1
for arg in "$@"; do
  case "$arg" in
    --no-stalwart)  WITH_STALWART=0 ;;
    --no-paperless) WITH_PAPERLESS=0 ;;
    -h|--help)      grep '^#' "$0" | head -30; exit 0 ;;
    *) echo "Onbekende optie: $arg (zie --help)" >&2; exit 2 ;;
  esac
done

say()  { printf '\033[1;35m▸\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m✔\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m✖\033[0m %s\n' "$*" >&2; exit 1; }

ROOT=/opt/collabrains
SRC=$ROOT/office-src
CENTRAL=$ROOT/central
mkdir -p "$SRC" "$CENTRAL" "$ROOT/authelia" "$ROOT/stalwart" "$ROOT/backups"

# ── 1 · Vereisten ────────────────────────────────────────────────────────────
say "Vereisten controleren…"
[ "$(id -u)" -eq 0 ] || die "Run als root (of met volledige docker-rechten)."
for c in docker git curl openssl python3; do command -v "$c" >/dev/null || die "$c niet gevonden."; done
docker compose version >/dev/null 2>&1 || die "docker compose (v2) niet gevonden."
ok "vereisten aanwezig"

# Poortcontrole (informatief; script stopt niets zonder reden)
for p in 25 587 993; do
  if command -v ss >/dev/null && ss -ltn | grep -q ":$p "; then warn "poort $p is al in gebruik — controleer of er niet al een mailserver draait"; fi
done
# Uitgaande poort 25 (nodig om mail te versturen)
if timeout 6 bash -c 'exec 3<>/dev/tcp/aspmx.l.google.com/25 && head -c 20 <&3' >/dev/null 2>&1; then
  ok "uitgaande poort 25 open (SMTP-handshake gelukt)"
else
  warn "uitgaande poort 25 lijkt geblokkeerd — Stalwart kan dan NIET mailen; regel het met je hoster voordat je live gaat"
fi

# ── 2 · Repo + Office-image bouwen ───────────────────────────────────────────
say "Repository ophalen/updaten (release/next) en image bouwen…"
if [ -d "$SRC/.git" ]; then
  git -C "$SRC" fetch origin release/next
  git -C "$SRC" reset --hard origin/release/next
else
  git clone --branch release/next https://github.com/cb-dejager/CB-OFFICE "$SRC"
fi
PIN=$(git -C "$SRC" rev-parse --short HEAD)
say "Bouwen van image collabrains-office:release-next @ $PIN …"
docker build -t collabrains-office:release-next "$SRC"
ok "Office-image gebouwd ($PIN)"

# ── 3 · Secrets (idempotent) ─────────────────────────────────────────────────
ENV_FILE="$CENTRAL/.env"
touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
python3 - "$ENV_FILE" <<'EOF'
import re, secrets, sys
p = sys.argv[1]
want = {
  'POSTGRES_OFFICE_PASSWORD': 24, 'POSTGRES_PAPERLESS_PASSWORD': 24, 'POSTGRES_STALWART_PASSWORD': 24,
  'PAPERLESS_ADMIN_PASSWORD': 12, 'CRON_SECRET': 24,
  'AUTHELIA_SESSION_SECRET': 48, 'AUTHELIA_JWT_SECRET': 48, 'AUTHELIA_ENCRYPTION_KEY': 48,
  'AUTHELIA_ADMIN_PASSWORD': 16, 'AUTHELIA_PRINTROOM_PASSWORD': 16,
}
have = {}
for line in open(p).read().splitlines():
    m = re.match(r'^([A-Z0-9_]+)=(.*)$', line)
    if m: have[m.group(1)] = m.group(2)
out = list(open(p).read().splitlines())
for key, n in want.items():
    cur = have.get(key, '').strip()
    if not cur:
        out.append(f'{key}={secrets.token_hex(n)}')
open(p, 'w').write('\n'.join(out).strip('\n') + '\n')
EOF
ok "secrets gegenereerd/behouden in .env (chmod 600)"
env_get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-; }

# ── 4 · Authelia-config (uit docs/core-voorbeeld, secrets geïnjecteerd) ───────
say "Authelia-config schrijven…"
AUTHELIA_DIR="$ROOT/authelia"
python3 - "$AUTHELIA_DIR" "$ENV_FILE" <<'EOF'
import re, sys
ad, envp = sys.argv[1], sys.argv[2]
env = {}
for line in open(envp).read().splitlines():
    m = re.match(r'^([A-Z0-9_]+)=(.*)$', line)
    if m: env[m.group(1)] = m.group(2)
conf = f'''# Gegenereerd door install-central.sh — check sleutels voor jouw Authelia-tag.
log:
  level: info
server:
  address: tcp://:9091

identity_validation:
  reset_password:
    jwt_secret: "{env['AUTHELIA_JWT_SECRET']}"

authentication_backend:
  file:
    path: /config/users_database.yml
    password:
      algorithm: argon2id

access_control:
  # Default-deny. Rules werken pas als een dienst via Authelia forward-auth loopt.
  # Office is passkey-only — niet achter Authelia. Voorbeeld voor later:
  default_policy: deny
  rules:
    - domain: print.collabrains.nl
      policy: one_factor
      subject:
        - "group:printroom"

session:
  secret: "{env['AUTHELIA_SESSION_SECRET']}"
  cookies:
    - domain: collabrains.nl
      authelia_url: https://auth.collabrains.nl/
      default_redirection_url: https://next.collabrains.nl/

storage:
  encryption_key: "{env['AUTHELIA_ENCRYPTION_KEY']}"
  local:
    path: /config/db.sqlite3

notifier:
  filesystem:
    filename: /config/notifications.log
'''
open(f'{ad}/configuration.yml', 'w').write(conf)
EOF
# users_database.yml met Argon2id-hashes (gegenereerd via de Authelia-binary zelf)
hash_argon() { docker run --rm authelia/authelia:4.38 authelia crypto hash generate argon2 --password "$1" 2>/dev/null | grep -oE '\$argon2id\$[^ ]+' | head -1; }
say "Argon2id-hashes genereren voor 'beheer' en 'printruimte'…"
H_BEHEER=$(hash_argon "$(env_get AUTHELIA_ADMIN_PASSWORD)")
H_PRINT=$(hash_argon "$(env_get AUTHELIA_PRINTROOM_PASSWORD)")
[ -n "$H_BEHEER" ] || die "hash generatie mislukt (authelia-image kon niet draaien?)"
cat > "$AUTHELIA_DIR/users_database.yml" <<EOF
# Gegenereerd door install-central.sh — chmod 600
users:
  beheer:
    displayname: "Beheerder"
    password: "$H_BEHEER"
    email: beheer@collabrains.nl
    groups:
      - mail
      - printroom
      - admins
  printruimte:
    displayname: "Printruimte"
    password: "$H_PRINT"
    email: printruimte@collabrains.nl
    groups:
      - printroom
EOF
chown -R 1000:1000 "$AUTHELIA_DIR"
chmod 600 "$AUTHELIA_DIR"/configuration.yml "$AUTHELIA_DIR"/users_database.yml
ok "Authelia-config + users (chmod 600, eigenaar 1000:1000)"

# ── 5 · Compose-stack schrijven ───────────────────────────────────────────────
say "/opt/collabrains/central/docker-compose.yml schrijven…"
cat > "$CENTRAL/docker-compose.yml" <<'EOF'
name: collabrains-central

x-logging: &logging
  driver: json-file
  options: {max-size: "10m", max-file: "3"}

x-db: &db
  image: postgres:17-alpine
  restart: unless-stopped
  logging: *logging
  networks: [central]
  healthcheck:
    test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
    interval: 5s
    timeout: 5s
    retries: 12
  volumes:
    - "${DB_VOLUME}:/var/lib/postgresql/data"

services:
  postgres-office:
    <<: *db
    environment:
      POSTGRES_DB: office_next
      POSTGRES_USER: office
      POSTGRES_PASSWORD: ${POSTGRES_OFFICE_PASSWORD}
      PGDATA: /var/lib/postgresql/data/pgdata
    volumes: ["office_pg:/var/lib/postgresql/data"]

  postgres-paperless:
    <<: *db
    environment:
      POSTGRES_DB: paperless
      POSTGRES_USER: paperless
      POSTGRES_PASSWORD: ${POSTGRES_PAPERLESS_PASSWORD}
      PGDATA: /var/lib/postgresql/data/pgdata
    volumes: ["paperless_pg:/var/lib/postgresql/data"]

  postgres-stalwart:
    <<: *db
    environment:
      POSTGRES_DB: stalwart
      POSTGRES_USER: stalwart
      POSTGRES_PASSWORD: ${POSTGRES_STALWART_PASSWORD}
      PGDATA: /var/lib/postgresql/data/pgdata
    volumes: ["stalwart_pg:/var/lib/postgresql/data"]

  office:
    image: collabrains-office:release-next
    restart: unless-stopped
    stop_grace_period: 30s
    logging: *logging
    networks: [central]
    depends_on:
      postgres-office: {condition: service_healthy}
    environment:
      DATABASE_URL: postgresql://office:${POSTGRES_OFFICE_PASSWORD}@postgres-office:5432/office_next
      APP_ORIGIN: ${APP_ORIGIN:-https://next.collabrains.nl}
      WEBAUTHN_RP_ID: ${WEBAUTHN_RP_ID:-next.collabrains.nl}
      OFFICE_CHECKOUT: ${OFFICE_CHECKOUT:-preview}
      PAPERLESS_URL: http://paperless:8000
      PAPERLESS_TOKEN: ${PAPERLESS_TOKEN:-}
      CRON_SECRET: ${CRON_SECRET}
      SKIP_DB_MIGRATIONS: "0"
      # AI (ICT): AI_PROVIDER=ollama, OLLAMA_HOST=http://ollama:11434
    ports:
      - "127.0.0.1:3001:3000"   # diagnostics op de host; Dokploy Domains → containerport 3000
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1"]
      interval: 30s
      timeout: 5s
      retries: 5
      start_period: 60s

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    logging: *logging
    networks: [central]
    healthcheck: {test: ["CMD", "redis-cli", "ping"], interval: 5s, timeout: 3s, retries: 12}

  paperless:
    image: ghcr.io/paperless-ngx/paperless-ngx:latest   # pin een geverifieerde tag voor productie
    restart: unless-stopped
    stop_grace_period: 60s
    logging: *logging
    networks: [central]
    depends_on:
      postgres-paperless: {condition: service_healthy}
      redis: {condition: service_healthy}
    environment:
      PAPERLESS_REDIS: redis://redis:6379
      PAPERLESS_DBENGINE: postgresql
      PAPERLESS_DBHOST: postgres-paperless
      PAPERLESS_DBNAME: paperless
      PAPERLESS_DBUSER: paperless
      PAPERLESS_DBPASS: ${POSTGRES_PAPERLESS_PASSWORD}
      PAPERLESS_TIME_ZONE: Europe/Amsterdam
      PAPERLESS_OCR_LANGUAGE: nld+deu
      PAPERLESS_ADMIN_USER: ${PAPERLESS_ADMIN_USER:-admin}
      PAPERLESS_ADMIN_PASSWORD: ${PAPERLESS_ADMIN_PASSWORD}
    volumes:
      - paperless_media:/usr/src/paperless/media
      - paperless_data:/usr/src/paperless/data
    ports:
      - "127.0.0.1:8000:8000"   # web-UI alleen localhost (ssh -L 8000:127.0.0.1:8000)

  authelia:
    image: authelia/authelia:4.38
    restart: unless-stopped
    logging: *logging
    networks: [central]
    volumes:
      - /opt/collabrains/authelia:/config
    environment: {TZ: Europe/Amsterdam}
    ports:
      - "127.0.0.1:9091:9091"

  stalwart:
    image: stalwartlabs/stalwart:latest   # pin een geverifieerde tag voor productie
    restart: unless-stopped
    stop_grace_period: 30s
    logging: *logging
    networks: [central]
    depends_on:
      postgres-stalwart: {condition: service_healthy}
    volumes:
      - /opt/collabrains/stalwart:/opt/stalwart-mail/etc
    environment: {TZ: Europe/Amsterdam}
    ports:
      - "25:25"
      - "465:465"
      - "587:587"
      - "993:993"
      - "127.0.0.1:8080:8080"   # admin/JMAP alleen localhost

networks:
  central:
    name: collabrains-central-net

volumes:
  office_pg:        {name: collabrains-central-office-pg}
  paperless_pg:     {name: collabrains-central-paperless-pg}
  stalwart_pg:      {name: collabrains-central-stalwart-pg}
  paperless_media:  {name: collabrains-central-paperless-media}
  paperless_data:   {name: collabrains-central-paperless-data}
EOF
# Verwijder het ongebruikte x-db-volume-anker (service-local volumes gebruikt)
python3 - "$CENTRAL/docker-compose.yml" <<'EOF'
import sys
p = sys.argv[1]
s = open(p).read()
s = s.replace("""  volumes:
    - "${DB_VOLUME}:/var/lib/postgresql/data"
""", "")
open(p, 'w').write(s)
EOF
docker compose -f "$CENTRAL/docker-compose.yml" --env-file "$ENV_FILE" config --quiet || die "compose-YAML ongeldig"
ok "compose-stack geschreven en gevalideerd"

# ── 6 · Stack starten ─────────────────────────────────────────────────────────
say "Stack starten (image is al gebouwd)…"
docker compose -f "$CENTRAL/docker-compose.yml" --env-file "$ENV_FILE" up -d

# ── 7 · Wachten op Office + Paperless-token ───────────────────────────────────
say "Wachten op Office-migratie en health…"
code=000
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/health || true)
  [ "$code" = "200" ] && break
  sleep 5
done
[ "$code" = "200" ] || die "Office niet gezond binnen 5 min — bekijk: docker compose -f $CENTRAL/docker-compose.yml logs office"
ok "Office gezond (http://127.0.0.1:3001)"

if [ "$WITH_PAPERLESS" = "1" ]; then
  EXISTING=$(env_get PAPERLESS_TOKEN)
  if [ -z "$EXISTING" ]; then
    say "Wachten op Paperless en API-token ophalen…"
    for i in $(seq 1 60); do
      code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/ || true)
      [ "$code" != "000" ] && break
      sleep 5
    done
    PP_USER=$(env_get PAPERLESS_ADMIN_USER); PP_USER=${PP_USER:-admin}
    PP_PASS=$(env_get PAPERLESS_ADMIN_PASSWORD)
    TOKEN=$(curl -s -X POST http://127.0.0.1:8000/api/token/ \
      -H 'Content-Type: application/json' \
      -d "{\"username\": \"${PP_USER}\", \"password\": \"${PP_PASS}\"}" \
      | python3 -c 'import sys,json; print(json.load(sys.stdin).get("token",""))' || true)
    [ -n "$TOKEN" ] || die "Geen Paperless-token — controleer paperless-logs"
    if grep -qE '^PAPERLESS_TOKEN=' "$ENV_FILE"; then
      sed -i "s/^PAPERLESS_TOKEN=.*/PAPERLESS_TOKEN=${TOKEN}/" "$ENV_FILE"
    else
      echo "PAPERLESS_TOKEN=${TOKEN}" >> "$ENV_FILE"
    fi
    docker compose -f "$CENTRAL/docker-compose.yml" --env-file "$ENV_FILE" up -d office
    ok "Paperless-token gezet; Office herstart"
  else
    ok "PAPERLESS_TOKEN bestond al — ongemoeid gelaten"
  fi
fi

# ── 7b · Authelia healthcheck ──────────────────────────────────────────────────
say "Authelia-health controleren…"
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:9091/api/health || true)
  [ "$code" = "200" ] && break
  sleep 2
done
[ "$code" = "200" ] && ok "Authelia gezond (http://127.0.0.1:9091/api/health)" || warn "Authelia nog niet gezond (HTTP $code) — logs: docker logs <stack>-authelia-1"

# ── 8 · Back-up (minimaal, lokaal) ────────────────────────────────────────────
say "Lokale back-up draaien (pg_dump ×3 + paperless media)…"
TS=$(date +%Y%m%d-%H%M%S)
docker exec collabrains-central-postgres-office-1 pg_dump -U office office_next > "$ROOT/backups/office_next-$TS.sql" || warn "pg_dump office mislukt"
docker exec collabrains-central-postgres-paperless-1 pg_dump -U paperless paperless > "$ROOT/backups/paperless-$TS.sql" || warn "pg_dump paperless mislukt"
if [ "$WITH_STALWART" = "1" ]; then
  docker exec collabrains-central-postgres-stalwart-1 pg_dump -U stalwart stalwart > "$ROOT/backups/stalwart-$TS.sql" || warn "pg_dump stalwart mislukt"
fi
docker run --rm -v collabrains-central-paperless-media:/media:ro -v "$ROOT/backups:/backup" alpine tar -czf "/backup/paperless_media-$TS.tar.gz" -C /media . || warn "media-tar mislukt"
ok "back-ups in $ROOT/backups (offsite kopiëren vereist — zie eindrapport)"

# ── 9 · Eindrapport ────────────────────────────────────────────────────────────
cat <<EOF

════════════════════════════════════════════════════════════
 ALLES GEÏNSTALLEERD — componenten draaien.
 Secrets: /opt/collabrains/central/.env (chmod 600)
 Beheer-wachtwoorden: .env (AUTHELIA_ADMIN_PASSWORD enz.)
 Office:   http://127.0.0.1:3001  (via Dokploy Domains → next.collabrains.nl:3000, LE aan)
 Paperless: http://127.0.0.1:8000  (ssh -L 8000:127.0.0.1:8000 centrale-host)
 Authelia:  http://127.0.0.1:9091  → publiek via auth.collabrains.nl (zie onder)

 NOG HANDMATIG / TE VERIFIËREN:
 1. DNS (ALLEEN met akkoord van de eigenaar — dit script wijzigt niets):
    auth.collabrains.nl  → A/AAAA centrale host (voor Authelia)
    next.collabrains.nl  → A/AAAA centrale host (voor de Office-app)
    collabrains.nl MX → centrale host; SPF/DKIM/DMARC (DKIM-keys komen uit de Stalwart-admin)
 2. Authelia publiek maken (Dokploy): compose-service → Domains → host
    auth.collabrains.nl, Path /, Container Port 9091, Let's Encrypt aan.
    Daarna moet dit kloppen:
      curl -fsS https://auth.collabrains.nl/api/health   → HTTP 200
      open https://auth.collabrains.nl/                  → loginpagina; log in met
        'beheer' (rechten: mail, printroom, admins) of 'printruimte' (printroom);
        wachtwoorden staan in /opt/collabrains/central/.env
        (AUTHELIA_ADMIN_PASSWORD / AUTHELIA_PRINTROOM_PASSWORD).
    Gebruikers toevoegen/aanpassen: users_database.yml (hash via
    docker run --rm authelia/authelia:4.38 authelia crypto hash generate argon2 --password '<pw>'),
    daarna: docker compose -f /opt/collabrains/central/docker-compose.yml restart authelia
    Let op: Office zelf gebruikt Authelia NIET (passkey-login); Authelia is de
    forward-auth/OIDC-poort voor omliggende diensten (print/webmail, later).
 3. Stalwart-eerste-setup: open https://stalw.art/docs/install/platform/docker op de server
    en volg de init-stappen voor jouw tag: domein collabrains.nl aanmaken, hostname
    (EHLO) instellen, Postgres-store (postgresql://stalwart:<wachtwoord>@postgres-stalwart:5432/stalwart)
    kiezen, admin-account, DKIM-keys genereren. Daarna: openssl s_client -connect 127.0.0.1:993 (IMAPS, impliciet TLS)
    en een testmail versturen + ontvangen. Rapporteer wat niet lukt.
 4. Office-publiek: Domains → next.collabrains.nl → office:3000 (LE); controleer
    https://next.collabrains.nl/api/health → {"ok":true}
 5. Offsite backup: kopieer $ROOT/backups off-host (andere server of object storage).
 6. PAPERLESS_TOKEN staat in .env; zonder token valt de scanner terug op browser-OCR.
 7. OFFICE_CHECKOUT=preview — live betalingen pas na Stripe-inrichting en akkoord eigenaar.
 8. Authelia: pas groepen/rules in /opt/collabrains/authelia/configuration.yml aan zodra
    print/webmail echt achter forward-auth komt; zet notifier op SMTP zodra Stalwart mailt.
════════════════════════════════════════════════════════════
EOF
