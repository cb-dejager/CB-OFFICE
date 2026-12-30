#!/usr/bin/env bash
# CollaBrains Office — alles-in-één installer voor één host.
# Installeert en start de VOLLEDIGE stack: Office-app + PostgreSQL (migraties
# automatisch) + Paperless-OCR (admin + API-token automatisch aangemaakt).
#
# Gebruik:
#   chmod +x install.sh
#   ./install.sh                  # Office + DB + Paperless-OCR
#   ./install.sh --with-ollama    # … en lokaal Ollama (AI zonder cloud-sleutel)
#   ./install.sh --no-paperless   # alleen Office + DB (scanner valt terug op browser-OCR)
#
# Resultaat:  http://localhost:3000  (Office)   ·   http://127.0.0.1:8000  (Paperless)
# Secrets staan in .env (chmod 600). Niet committen, niet delen.
# Idempotent: bestaande .env en volumes blijven behouden; al gezette tokens worden niet overschreven.

set -euo pipefail
cd "$(dirname "$0")"

WITH_PAPERLESS=1
WITH_OLLAMA=0
for arg in "$@"; do
  case "$arg" in
    --with-ollama)  WITH_OLLAMA=1 ;;
    --no-paperless) WITH_PAPERLESS=0 ;;
    -h|--help)
      grep '^#' "$0" | head -20; exit 0 ;;
    *) echo "Onbekende optie: $arg (zie --help)" >&2; exit 2 ;;
  esac
done

say()  { printf '\033[1;35m▸\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m✔\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m✖\033[0m %s\n' "$*" >&2; exit 1; }

# ── 1 · Vereisten ─────────────────────────────────────────────────────────────
say "Vereisten controleren…"
command -v docker  >/dev/null || die "docker niet gevonden. Installeer Docker Engine + compose plugin eerst."
if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  die "docker compose (v2) niet gevonden. Installeer de compose-plugin of docker-compose."
fi
command -v openssl >/dev/null || die "openssl niet gevonden."
command -v curl    >/dev/null || die "curl niet gevonden."
ok "docker + compose + openssl + curl aanwezig"

COMPOSE_FILES=(-f compose.standalone.yml)
PROFILES=()
[ "$WITH_PAPERLESS" = "1" ] && PROFILES+=(--profile paperless)
[ "$WITH_OLLAMA"    = "1" ] && PROFILES+=(--profile ai)

# ── 2 · .env klaarmaken (generate alleen wat leeg is) ─────────────────────────
if [ ! -f .env ]; then
  say ".env aanmaken (.env.standalone.example als basis)…"
  cp .env.standalone.example .env
fi
python3 - <<'EOF'
import re, secrets
lines = open('.env').read().splitlines()
secrets_map = {
  'POSTGRES_PASSWORD': 24,
  'PAPERLESS_DB_PASSWORD': 24,
  'PAPERLESS_ADMIN_PASSWORD': 12,
  'CRON_SECRET': 24,
}
out, seen = [], set()
for line in lines:
    m = re.match(r'^([A-Z0-9_]+)=', line)
    if m and m.group(1) in secrets_map:
        key = m.group(1)
        seen.add(key)
        if line.split('=', 1)[1].strip():
            out.append(line)          # al gezet → behouden
        else:
            out.append(f'{key}={secrets.token_hex(secrets_map[key])}')
    else:
        out.append(line)
for key, n in secrets_map.items():
    if key not in seen:
        out.append(f'{key}={secrets.token_hex(n)}')
open('.env', 'w').write('\n'.join(out) + '\n')
EOF
chmod 600 .env
ok ".env staat (chmod 600); ontbrekende secrets zijn willekeurig gegenereerd"

env_get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2-; }
APP_ORIGIN=$(env_get APP_ORIGIN); APP_ORIGIN=${APP_ORIGIN:-http://localhost:3000}
PP_PORT=$(env_get PAPERLESS_PORT); PP_PORT=${PP_PORT:-8000}
APP_PORT=$(env_get APP_PORT); APP_PORT=${APP_PORT:-3000}

# ── 3 · Builden en starten ────────────────────────────────────────────────────
say "Images bouwen en stack starten (dit kan enkele minuten duren)…"
$COMPOSE "${COMPOSE_FILES[@]}" "${PROFILES[@]}" --env-file .env up --build -d
ok "Containers gestart"

# ── 4 · Wachten op Office ──────────────────────────────────────────────────────
say "Wachten tot Office gezond is (migraties lopen bij de eerste start)…"
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${APP_PORT}/api/health" || true)
  if [ "$code" = "200" ]; then ok "Office is gezond (http://localhost:${APP_PORT})"; break; fi
  sleep 5
  [ "$i" = "60" ] && die "Office werd niet gezond binnen 5 minuten. Bekijk: $COMPOSE ${COMPOSE_FILES[*]} logs office"
done

# ── 5 · Paperless: token ophalen en in .env zetten ────────────────────────────
if [ "$WITH_PAPERLESS" = "1" ]; then
  EXISTING_TOKEN=$(env_get PAPERLESS_TOKEN)
  if [ -n "$EXISTING_TOKEN" ]; then
    ok "PAPERLESS_TOKEN staat al in .env — overgeslagen"
  else
    say "Wachten tot Paperless bereikbaar is…"
    for i in $(seq 1 60); do
      code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PP_PORT}/api/" || true)
      if [ "$code" != "000" ]; then ok "Paperless reageert (HTTP $code)"; break; fi
      sleep 5
      [ "$i" = "60" ] && die "Paperless werd niet bereikbaar binnen 5 minuten. Bekijk: $COMPOSE ${COMPOSE_FILES[*]} --profile paperless logs paperless"
    done

    say "API-token ophalen via /api/token/ (admin uit .env)…"
    PP_USER=$(env_get PAPERLESS_ADMIN_USER); PP_USER=${PP_USER:-admin}
    PP_PASS=$(env_get PAPERLESS_ADMIN_PASSWORD)
    [ -n "$PP_PASS" ] || die "PAPERLESS_ADMIN_PASSWORD ontbreekt in .env — vul het in en draai dit script opnieuw."
    token=$(curl -s -X POST "http://127.0.0.1:${PP_PORT}/api/token/" \
      -H 'Content-Type: application/json' \
      -d "{\"username\": \"${PP_USER}\", \"password\": \"${PP_PASS}\"}" \
      | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d.get("token",""))' || true)
    [ -n "$token" ] || die "Geen token ontvangen van Paperless. Controleer admin-gegevens in .env en de paperless-logs."
    python3 - "$token" <<'EOF'
import re, sys
token = sys.argv[1]
s = open('.env').read()
if re.search(r'(?m)^PAPERLESS_TOKEN=', s):
    s = re.sub(r'(?m)^PAPERLESS_TOKEN=.*$', f'PAPERLESS_TOKEN={token}', s)
else:
    s = s.rstrip('\n') + f'\nPAPERLESS_TOKEN={token}\n'
open('.env', 'w').write(s)
EOF
    chmod 600 .env
    ok "PAPERLESS_TOKEN opgeslagen in .env"
    say "Office herstarten met het token…"
    $COMPOSE "${COMPOSE_FILES[@]}" --env-file .env up -d office
  fi
fi

# ── 6 · Klaar ──────────────────────────────────────────────────────────────────
echo
ok "CollaBrains Office draait."
echo "   Office:    ${APP_ORIGIN}"
[ "$WITH_PAPERLESS" = "1" ] && echo "   Paperless: http://127.0.0.1:${PP_PORT}  (admin: $(env_get PAPERLESS_ADMIN_USER) / wachtwoord in .env)"
echo
echo "Belangrijk:"
echo "   • Scans die je herkent worden PERMANENT in Paperless gearchiveerd (nld+deu OCR)."
echo "   • OFFICE_CHECKOUT=preview: echte betalingen pas na 'live' + Stripe-keys in .env."
echo "   • Publiek bereikbaar? Zet APP_ORIGIN/WEBAUTHN_RP_ID op het domein en zet TLS in je eigen reverse proxy."
echo "   • Logs:  $COMPOSE ${COMPOSE_FILES[*]} logs -f office"
echo "   • Stoppen: $COMPOSE ${COMPOSE_FILES[*]} down       (volumes blijven bestaan)"
