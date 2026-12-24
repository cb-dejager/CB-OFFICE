#!/usr/bin/env bash
# Systemd lifecycle hook for the canonical service. It uses only the official
# Compose checkout and the already-registered host NetBird identity.
set -Eeuo pipefail
umask 077
readonly EXPECTED_HOST=cbhq002
readonly ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
readonly COMPOSE_FILE="$ROOT_DIR/compose.yaml"
mode="${1:-}"

stop() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
host="$(hostname -s 2>/dev/null || hostname)"
[[ "${host,,}" == "$EXPECTED_HOST" ]] || stop "Lifecycle hook is restricted to CBHQ002."
(( EUID == 0 )) || stop "Lifecycle hook requires root."
[[ "$mode" == --start || "$mode" == --stop ]] || stop "Expected --start or --stop."
project="${POSTAI_COMPOSE_PROJECT:-}"
[[ "$project" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$ ]] || stop "PostAI Compose project identity is missing."

mapfile -t owned_ollama < <(docker ps -aq --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')
if [[ "$mode" == --stop ]]; then
  ((${#owned_ollama[@]} <= 1)) || stop "More than one PostAI-owned Ollama container exists; refusing to stop any."
  if ((${#owned_ollama[@]} == 1)); then
    docker info >/dev/null 2>&1 || exit 0 # Docker itself is stopping; its own service manager will recover.
    cid="${owned_ollama[0]}"
    workdir="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$cid" 2>/dev/null || true)"
    [[ "$(realpath -m "$workdir")" == "$ROOT_DIR" ]] || stop "Refusing to stop an Ollama container from another source checkout."
    config_files="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$cid" 2>/dev/null || true)"
    case ",$config_files," in *",$COMPOSE_FILE,"*) ;; *) stop "Refusing to stop an Ollama container from another Compose file." ;; esac
    [[ "$(docker inspect --format '{{.Config.Image}}' "$cid" 2>/dev/null || true)" == "ollama/ollama:0.40.22" ]] || stop "Refusing to stop a noncanonical Ollama image."
    docker stop "$cid" >/dev/null
  fi
  exit 0
fi

systemctl is-active --quiet netbird.service || stop "Existing NetBird service is not active; Ollama was not started."
systemctl is-active --quiet docker.service || stop "Docker service is not active."
[[ -f "$COMPOSE_FILE" ]] || stop "Canonical Compose file is missing."
remote="$(git -C "$ROOT_DIR" config --get remote.origin.url 2>/dev/null || true)"
case "$remote" in
  https://github.com/cb-dejager/postai.git|https://github.com/cb-dejager/postai|git@github.com:cb-dejager/postai.git|ssh://git@github.com/cb-dejager/postai.git) ;;
  *) stop "This is not the approved PostAI source checkout." ;;
esac

# Match healthy web/db containers to this exact source checkout and project.
for service in web db; do
  mapfile -t matches < <(docker ps -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$service")
  ((${#matches[@]} == 1)) || stop "Expected exactly one running PostAI $service container."
  cid="${matches[0]}"
  workdir="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$cid" 2>/dev/null || true)"
  [[ "$(realpath -m "$workdir")" == "$ROOT_DIR" ]] || stop "PostAI $service is not owned by this Compose checkout."
  config_files="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$cid" 2>/dev/null || true)"
  case ",$config_files," in *",$COMPOSE_FILE,"*) ;; *) stop "PostAI $service is not using this compose.yaml." ;; esac
  [[ "$(docker inspect --format '{{.State.Health.Status}}' "$cid" 2>/dev/null || true)" == healthy ]] || stop "PostAI $service is not healthy."
  if [[ "$service" == db ]]; then
    db_volume="$(docker inspect --format '{{range .Mounts}}{{if and (eq .Type "volume") (eq .Destination "/var/lib/postgresql/data")}}{{.Name}}{{end}}{{end}}' "$cid" 2>/dev/null || true)"
    [[ -n "$db_volume" ]] || stop "PostAI database named persistence is missing."
    db_volume_labels="$(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}' "$db_volume" 2>/dev/null || true)"
    [[ "$db_volume_labels" == "$project|postai_pgdata" ]] || stop "PostAI database storage is not the existing project-owned postai_pgdata volume."
  fi
done

mem="$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)"
swap="$(awk '/^SwapFree:/ {print $2}' /proc/meminfo)"
docker_root="$(docker info --format '{{.DockerRootDir}}')"
disk="$(df -Pk "$docker_root" | awk 'NR==2 {print $4}')"
cpus="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 0)"
load="$(awk '{print $1}' /proc/loadavg)"
(( mem >= 3584 * 1024 && swap >= 512 * 1024 && disk >= 10 * 1024 * 1024 && cpus >= 2 )) || stop "Current resource gate failed; Ollama remains stopped."
awk -v l="$load" -v c="$cpus" 'BEGIN {exit !(l < c * 0.75)}' || stop "Current load gate failed; Ollama remains stopped."

netbird_data="$(python3 "$ROOT_DIR/scripts/netbird_address.py")" || stop "Existing NetBird identity/address is unavailable; no fallback bind is allowed."
read -r interface netbird_ip <<< "$netbird_data"
[[ -n "$interface" && -n "$netbird_ip" ]] || stop "NetBird address discovery returned incomplete data."
export OLLAMA_NETBIRD_IP="$netbird_ip"
(cd "$ROOT_DIR" && docker compose --profile local-ai --project-name "$project" -f "$COMPOSE_FILE" config --format json \
  | python3 "$ROOT_DIR/scripts/validate-ollama-compose.py" "$netbird_ip") || stop "Canonical Compose security validation failed."
(cd "$ROOT_DIR" && docker compose --profile local-ai --project-name "$project" -f "$COMPOSE_FILE" up -d --no-deps --pull never ollama) || stop "Canonical Ollama service could not be started."

mapfile -t running_ollama < <(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')
((${#running_ollama[@]} == 1)) || stop "Expected exactly one running PostAI Ollama container."
ollama_id="${running_ollama[0]}"
[[ "$(docker inspect --format '{{.Config.Image}}' "$ollama_id")" == "ollama/ollama:0.40.22" ]] || stop "Running Ollama image differs from the canonical pin."
ports="$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$ollama_id")"
labels="$(docker inspect --format '{{json .Config.Labels}}' "$ollama_id")"
mounts="$(docker inspect --format '{{json .Mounts}}' "$ollama_id")"
networks="$(docker inspect --format '{{json .NetworkSettings.Networks}}' "$ollama_id")"
python3 - "$ROOT_DIR/scripts" "$project" "$netbird_ip" "$ports" "$labels" "$mounts" "$networks" <<'PY'
import json
import sys
sys.path.insert(0, sys.argv[1])
from ollama_deployment_checks import validate_container
try:
    validate_container(sys.argv[2], sys.argv[2], sys.argv[3], *[json.loads(value) for value in sys.argv[4:]])
except Exception as error:
    print(f"STOP: {error}", file=sys.stderr)
    raise SystemExit(1)
PY
for _ in $(seq 1 45); do
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$ollama_id" 2>/dev/null || true)"
  [[ "$health" == healthy ]] && exit 0
  sleep 2
done
stop "Ollama healthcheck did not become healthy. No provider setting was changed."
