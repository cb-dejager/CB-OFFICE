#!/usr/bin/env bash
# Guarded, host-specific installer for the canonical PostAI Compose Ollama service.
# --preflight is read-only. --apply starts/reconciles only Ollama, while the
# separate --pull-model command downloads only an explicit, approved tag after gates.
set -Eeuo pipefail
umask 077

readonly EXPECTED_HOST="cbhq002"
readonly ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
readonly COMPOSE_FILE="$ROOT_DIR/compose.yaml"
readonly MIN_AVAILABLE_KIB=$((3584 * 1024))
readonly MIN_SWAP_FREE_KIB=$((512 * 1024))
readonly MIN_DOCKER_DISK_KIB=$((10 * 1024 * 1024))
readonly MIN_CPU_THREADS=2

usage() {
  cat <<'HELP'
Usage:
  sudo bash scripts/postai-cbhq002-ollama-install.sh --preflight
  sudo bash scripts/postai-cbhq002-ollama-install.sh --apply \
    --confirm-netbird-policy --confirm-public-port-firewall-review
  sudo bash scripts/postai-cbhq002-ollama-install.sh --pull-model MODEL:TAG \
    --expected-digest sha256:REVIEWED_DIGEST --expected-size-bytes REVIEWED_SIZE \
    --confirm-model-pull --confirm-netbird-policy --confirm-public-port-firewall-review

CBHQ002-only guarded installer for the Ollama service in the official PostAI
Compose source. Preflight is read-only. Apply rechecks every gate, discovers the
existing host NetBird address, and runs only the explicitly profiled Compose
`up -d --no-deps ollama` from the verified source checkout. Apply never pulls a
model. The separate pull mode requires the reviewed exact digest and size; no
mode changes PostAI provider settings, edits the database, restarts web/db, runs
migrations, creates another Compose project, changes NetBird/firewall rules, or
cleans resources.

Apply requires prior independent review of central NetBird allow/deny rules and
Docker-aware public-interface denial. `--pull-model` requires a fresh capacity
pass, an explicit model name, reviewed manifest digest and expected download
size, an already-installed healthy local service, and no model currently loaded.
The approved artifact is bounded to 1.5 GiB and the gate preserves an additional
10 GiB Docker free-space reserve. It never activates an app provider.
The helper cannot authenticate to the NetBird management plane or claim those
external checks pass.
HELP
}

mode=""
confirm_policy=0
confirm_firewall=0
confirm_model_pull=0
model_tag=""
expected_digest=""
expected_size_bytes=""
while (($#)); do
  case "$1" in
    --preflight) [[ -z "$mode" ]] || { usage >&2; exit 2; }; mode=preflight ;;
    --apply) [[ -z "$mode" ]] || { usage >&2; exit 2; }; mode=apply ;;
    --pull-model)
      [[ -z "$mode" && $# -ge 2 ]] || { usage >&2; exit 2; }
      mode=pull
      model_tag="$2"
      shift
      ;;
    --confirm-netbird-policy) confirm_policy=1 ;;
    --confirm-public-port-firewall-review) confirm_firewall=1 ;;
    --expected-digest)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      expected_digest="$2"
      shift
      ;;
    --expected-size-bytes)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      expected_size_bytes="$2"
      shift
      ;;
    --confirm-model-pull) confirm_model_pull=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done
[[ -n "$mode" ]] || { usage >&2; exit 2; }

say() { printf '\n== %s ==\n' "$*"; }
stop() { printf 'STOP: %s\n' "$*" >&2; exit 1; }

host="$(hostname -s 2>/dev/null || hostname)"
if [[ "${host,,}" != "$EXPECTED_HOST" ]]; then
  printf "STOP: Expected CBHQ002; detected '%s'. No Docker or network checks were run.\n" "$host" >&2
  exit 2
fi
if (( EUID != 0 )); then
  stop "Run with sudo on CBHQ002. No changes were made."
fi

for tool in docker git python3 ip netbird ss df awk systemctl install; do
  command -v "$tool" >/dev/null 2>&1 || stop "Required host command '$tool' is missing; nothing was installed."
done
docker info >/dev/null 2>&1 || stop "Docker is not available to root."
docker compose version >/dev/null 2>&1 || stop "Docker Compose plugin is unavailable."
systemctl is-active --quiet netbird.service || stop "The existing netbird.service is not active; no Ollama action is allowed."
[[ "$ROOT_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || stop "Compose checkout path contains characters that cannot be safely represented in the managed systemd unit."
readonly SYSTEMD_UNIT="/etc/systemd/system/postai-ollama-netbird.service"
if [[ -e "$SYSTEMD_UNIT" ]] && ! grep -q '^# Managed by PostAI Ollama deployment$' "$SYSTEMD_UNIT"; then
  stop "A non-PostAI systemd unit already occupies postai-ollama-netbird.service; no changes made."
fi
[[ -f "$COMPOSE_FILE" ]] || stop "Canonical compose.yaml is missing from this checkout."

say "Verify repository source"
remote="$(git -C "$ROOT_DIR" config --get remote.origin.url 2>/dev/null || true)"
case "$remote" in
  https://github.com/cb-dejager/postai.git|https://github.com/cb-dejager/postai|git@github.com:cb-dejager/postai.git|ssh://git@github.com/cb-dejager/postai.git) ;;
  *) stop "This checkout is not the approved cb-dejager/postai source; use the official Dokploy/GitHub Compose source." ;;
esac

say "Discover exactly the healthy existing PostAI web/database pair"
mapfile -t running_ids < <(docker ps -q)
web_id=""
db_id=""
project=""
for cid in "${running_ids[@]}"; do
  service="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.service" }}' "$cid" 2>/dev/null || true)"
  [[ "$service" == web || "$service" == db ]] || continue
  working_dir="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$cid" 2>/dev/null || true)"
  [[ -n "$working_dir" && "$(realpath -m "$working_dir")" == "$ROOT_DIR" ]] || continue
  candidate_project="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$cid" 2>/dev/null || true)"
  [[ "$candidate_project" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$ ]] || stop "Compose project label is missing or invalid."
  if [[ -n "$project" && "$candidate_project" != "$project" ]]; then stop "The source checkout maps to multiple Compose projects."; fi
  project="$candidate_project"
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$cid" 2>/dev/null || true)"
  state="$(docker inspect --format '{{.State.Status}}' "$cid" 2>/dev/null || true)"
  [[ "$state" == running && "$health" == healthy ]] || stop "Existing PostAI $service container is not healthy."
  if [[ "$service" == web ]]; then
    [[ -z "$web_id" ]] || stop "More than one matching PostAI web container was found."
    web_id="$cid"
  else
    [[ -z "$db_id" ]] || stop "More than one matching PostAI db container was found."
    db_id="$cid"
  fi
done
[[ -n "$web_id" && -n "$db_id" && -n "$project" ]] || stop "Could not identify one healthy web/db pair owned by this exact Compose checkout."

config_files="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$web_id" 2>/dev/null || true)"
case ",$config_files," in
  *",$COMPOSE_FILE,"*) ;;
  *) stop "The running PostAI web container is not owned by this checkout's compose.yaml. Refusing a second Compose source." ;;
esac

# Confirm PostgreSQL has its own named persistent mount without reading database data.
db_mounts="$(docker inspect --format '{{range .Mounts}}{{if and (eq .Destination "/var/lib/postgresql/data") (eq .Type "volume")}}{{.Name}}{{end}}{{end}}' "$db_id" 2>/dev/null || true)"
[[ -n "$db_mounts" ]] || stop "Existing PostAI database has no named persistent volume at its PostgreSQL data path."
db_volume_labels="$(docker volume inspect --format '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}' "$db_mounts" 2>/dev/null || true)"
[[ "$db_volume_labels" == "$project|postai_pgdata" ]] || stop "Existing PostgreSQL storage is not the postai_pgdata volume owned by this exact Compose project."

# Refuse to adopt a pre-existing or foreign Ollama service/model cache. Repeat
# runs are permitted only for the service created and recorded by this installer.
mapfile -t existing_ollama_all < <(docker ps -aq --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')
((${#existing_ollama_all[@]} <= 1)) || stop "More than one Ollama container is associated with the PostAI project."
managed_unit=0
if [[ -f "$SYSTEMD_UNIT" ]] && grep -q '^# Managed by PostAI Ollama deployment$' "$SYSTEMD_UNIT" \
  && grep -Fq "Environment=POSTAI_COMPOSE_PROJECT=$project" "$SYSTEMD_UNIT" \
  && grep -Fq "ExecStart=/usr/bin/bash $ROOT_DIR/scripts/postai-cbhq002-ollama-lifecycle.sh --start" "$SYSTEMD_UNIT"; then
  managed_unit=1
fi
if ((${#existing_ollama_all[@]} == 1)); then
  old_ollama="${existing_ollama_all[0]}"
  [[ "$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$old_ollama" 2>/dev/null || true)" == "$ROOT_DIR" ]] || stop "Existing Ollama container is not owned by this exact PostAI source."
  old_ollama_config="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$old_ollama" 2>/dev/null || true)"
  case ",$old_ollama_config," in *",$COMPOSE_FILE,"*) ;; *) stop "Existing Ollama container is not owned by this exact compose.yaml." ;; esac
  [[ "$(docker inspect --format '{{.Config.Image}}' "$old_ollama" 2>/dev/null || true)" == "ollama/ollama:0.40.22" ]] || stop "Existing Ollama container is not the pinned image; it will not be adopted."
  (( managed_unit == 1 )) || stop "Existing Ollama container has no matching PostAI lifecycle unit; refusing to adopt it."
fi
mapfile -t ollama_volumes < <(docker volume ls -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.volume=postai_ollama')
if ((${#ollama_volumes[@]} > 0)); then
  (( managed_unit == 1 )) || stop "A postai_ollama volume already exists without this installer's managed lifecycle record; it will not be reused or modified."
  ((${#ollama_volumes[@]} == 1)) || stop "Multiple postai_ollama volumes are associated with this project."
fi

say "Resolve the existing NetBird interface and IPv4"
netbird_result="$(python3 "$ROOT_DIR/scripts/netbird_address.py")" || stop "Could not verify the existing NetBird address from the local daemon and host interface."
read -r netbird_interface netbird_ip <<< "$netbird_result"
[[ -n "$netbird_interface" && -n "$netbird_ip" ]] || stop "NetBird interface/address discovery returned incomplete data."

say "Check current host capacity (live values; no inference/model download)"
mem_available_kib="$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)"
swap_free_kib="$(awk '/^SwapFree:/ {print $2}' /proc/meminfo)"
root_dir="$(docker info --format '{{.DockerRootDir}}')"
docker_disk_kib="$(df -Pk "$root_dir" | awk 'NR==2 {print $4}')"
cpu_threads="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 0)"
load_1="$(awk '{print $1}' /proc/loadavg)"
(( mem_available_kib >= MIN_AVAILABLE_KIB )) || stop "Need at least 3.5 GiB available RAM before starting Ollama. No model will be pulled."
(( swap_free_kib >= MIN_SWAP_FREE_KIB )) || stop "Need at least 512 MiB free swap. No model will be pulled."
(( docker_disk_kib >= MIN_DOCKER_DISK_KIB )) || stop "Need at least 10 GiB free Docker storage. No model will be pulled."
(( cpu_threads >= MIN_CPU_THREADS )) || stop "Need at least two online CPU threads."
awk -v load="$load_1" -v cpus="$cpu_threads" 'BEGIN {exit !(load < cpus * 0.75)}' || stop "Load average exceeds the safe preflight threshold."
printf 'host=%s project=%s web=healthy db=healthy db_persistent_volume=present\n' "$host" "$project"
printf 'netbird_interface=%s netbird_ipv4=%s\n' "$netbird_interface" "$netbird_ip"
printf 'cpu_threads=%s load1=%s mem_available_mib=%s swap_free_mib=%s docker_disk_free_gib=%s\n' \
  "$cpu_threads" "$load_1" "$((mem_available_kib / 1024))" "$((swap_free_kib / 1024))" "$((docker_disk_kib / 1048576))"
printf 'resource_gates=pass ollama_limits=cpu:${OLLAMA_CPU_LIMIT:-1.0},memory:${OLLAMA_MEMORY_LIMIT:-2g},pids:256\n'

say "Check port 11434 and canonical Compose configuration"
listener="$(ss -H -ltn 'sport = :11434' 2>/dev/null || true)"
if [[ -n "$listener" ]]; then
  mapfile -t existing_ollama < <(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')
  ((${#existing_ollama[@]} == 1)) || stop "TCP/11434 is occupied but is not exactly one running Ollama service owned by this PostAI project."
  existing_id="${existing_ollama[0]}"
  existing_ports="$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$existing_id")"
  existing_labels="$(docker inspect --format '{{json .Config.Labels}}' "$existing_id")"
  existing_mounts="$(docker inspect --format '{{json .Mounts}}' "$existing_id")"
  existing_networks="$(docker inspect --format '{{json .NetworkSettings.Networks}}' "$existing_id")"
  python3 - "$ROOT_DIR/scripts" "$project" "$netbird_ip" "$existing_ports" "$existing_labels" "$existing_mounts" "$existing_networks" <<'PY_EXISTING' || stop "Existing TCP/11434 listener is not the correctly-owned NetBird-only Ollama service."
import json
import sys
sys.path.insert(0, sys.argv[1])
from ollama_deployment_checks import validate_container
try:
    validate_container(sys.argv[2], sys.argv[2], sys.argv[3], *[json.loads(value) for value in sys.argv[4:]])
except Exception:
    raise SystemExit(1)
PY_EXISTING
fi
export OLLAMA_NETBIRD_IP="$netbird_ip"
if ! (cd "$ROOT_DIR" && docker compose --profile local-ai --project-name "$project" -f "$COMPOSE_FILE" config --format json \
  | python3 "$ROOT_DIR/scripts/validate-ollama-compose.py" "$netbird_ip"); then
  stop "Canonical Compose security invariants did not validate; no services were changed."
fi

if [[ "$mode" == preflight ]]; then
  printf '\nRESULT=READ_ONLY_PREFLIGHT_PASSED\n'
  printf 'No images/models were pulled; no containers, settings, networks, firewall rules, or VPN state were changed.\n'
  exit 0
fi

if [[ "$mode" == pull ]]; then
  (( confirm_model_pull == 1 )) || stop "Model download requires --confirm-model-pull."
  (( confirm_policy == 1 && confirm_firewall == 1 )) || stop "Model download requires renewed NetBird policy and public-firewall review attestations."
  [[ "$model_tag" =~ ^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$ ]] || stop "Model tag is invalid."
  [[ "$expected_digest" =~ ^sha256:[a-fA-F0-9]{64}$ ]] || stop "An exact reviewed sha256 manifest digest is required."
  [[ "$expected_size_bytes" =~ ^[1-9][0-9]{0,9}$ ]] || stop "An explicit expected model size in bytes is required."
  (( expected_size_bytes <= 1610612736 )) || stop "Candidate exceeds the 1.5 GiB model artifact bound for this 2 GiB service limit."
  (( docker_disk_kib >= MIN_DOCKER_DISK_KIB + (expected_size_bytes + 1023) / 1024 )) || stop "Insufficient Docker storage for this artifact plus the required 10 GiB reserve."
  mapfile -t ollama_matches < <(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')
  ((${#ollama_matches[@]} == 1)) || stop "Expected exactly one running Ollama service in the existing PostAI project."
  ollama_id="${ollama_matches[0]}"
  [[ "$(docker inspect --format '{{.State.Health.Status}}' "$ollama_id" 2>/dev/null || true)" == healthy ]] || stop "Ollama is not healthy."
  [[ "$(docker inspect --format '{{.Config.Image}}' "$ollama_id")" == "ollama/ollama:0.40.22" ]] || stop "Ollama image pin mismatch."
  ports="$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$ollama_id")"
  labels="$(docker inspect --format '{{json .Config.Labels}}' "$ollama_id")"
  mounts="$(docker inspect --format '{{json .Mounts}}' "$ollama_id")"
  networks="$(docker inspect --format '{{json .NetworkSettings.Networks}}' "$ollama_id")"
  python3 - "$ROOT_DIR/scripts" "$project" "$netbird_ip" "$ports" "$labels" "$mounts" "$networks" <<'PY_MODEL_CONTAINER' || stop "Ollama ownership, port, volume, or network verification failed."
import json
import sys
sys.path.insert(0, sys.argv[1])
from ollama_deployment_checks import validate_container
try:
    validate_container(sys.argv[2], sys.argv[2], sys.argv[3], *[json.loads(value) for value in sys.argv[4:]])
except Exception:
    raise SystemExit(1)
PY_MODEL_CONTAINER
  inventory="$(python3 - "$netbird_ip" "$model_tag" "$expected_digest" "$expected_size_bytes" <<'PY_MODEL_API'
import json
import sys
import urllib.request
base = f"http://{sys.argv[1]}:11434"
model = sys.argv[2]
def get(path):
    with urllib.request.urlopen(base + path, timeout=8) as response:
        return json.load(response)
ps = get("/api/ps").get("models", [])
if ps:
    raise SystemExit("A model is loaded; refusing to download another model")
tags = get("/api/tags").get("models", [])
matches = [item for item in tags if isinstance(item, dict) and item.get("name") == model]
if matches:
    if matches[0].get("digest", "").lower() != sys.argv[3].lower():
        raise SystemExit("Installed exact model tag has a different digest than the reviewed candidate")
    if int(matches[0].get("size", -1)) != int(sys.argv[4]):
        raise SystemExit("Installed artifact size differs from the reviewed expected size")
    print("PRESENT")
else:
    print("ABSENT")
PY_MODEL_API
  )" || stop "Ollama API inventory failed, digest mismatched, or a model is currently loaded; no download was attempted."
  if [[ "$inventory" == PRESENT ]]; then
    printf 'RESULT=MODEL_ALREADY_PRESENT model=%s\n' "$model_tag"
    exit 0
  fi
  say "Pull the explicitly named model with streamed size enforcement"
  python3 - "$netbird_ip" "$model_tag" "$expected_digest" "$expected_size_bytes" <<'PY_MODEL_PULL'
import json
import sys
import time
import urllib.request
base = f"http://{sys.argv[1]}:11434"
model, expected_digest, expected_size = sys.argv[2], sys.argv[3].lower(), int(sys.argv[4])
request = urllib.request.Request(
    base + "/api/pull",
    data=json.dumps({"name": model, "stream": True}).encode("utf-8"),
    headers={"Content-Type": "application/json"}, method="POST")
deadline = time.monotonic() + 1800
layer_sizes = {}
completed = False
with urllib.request.urlopen(request, timeout=120) as response:
    for raw in response:
        if time.monotonic() >= deadline:
            raise SystemExit("Model transfer exceeded the 30-minute wall-clock limit")
        if len(raw) > 65536:
            raise SystemExit("Ollama returned an oversized pull-progress record")
        try:
            event = json.loads(raw)
        except json.JSONDecodeError:
            raise SystemExit("Ollama returned malformed pull-progress JSON") from None
        if not isinstance(event, dict):
            raise SystemExit("Ollama returned an invalid pull-progress record")
        if event.get("error"):
            raise SystemExit("Ollama model pull failed; see the local Ollama service logs")
        status = str(event.get("status", ""))
        if status == "success":
            completed = True
            continue
        if status.startswith("pulling ") and status != "pulling manifest":
            digest, total = event.get("digest"), event.get("total")
            if not isinstance(digest, str) or not digest or not isinstance(total, int) or total < 0:
                raise SystemExit("Cannot enforce the reviewed size: Ollama omitted layer digest/total")
            prior = layer_sizes.setdefault(digest, total)
            if prior != total:
                raise SystemExit("Ollama reported inconsistent sizes for one model layer")
            if sum(layer_sizes.values()) > expected_size:
                raise SystemExit("Registry layer sizes exceed the reviewed artifact bound; aborting pull")
        if status:
            print("pull_status=" + ("success" if status == "success" else "progress"))
if not completed:
    raise SystemExit("Ollama pull stream ended without success")
with urllib.request.urlopen(base + "/api/tags", timeout=8) as response:
    models = json.load(response).get("models", [])
matches = [item for item in models if isinstance(item, dict) and item.get("name") == model]
if not matches:
    raise SystemExit("Model pull completed but exact model tag is absent from the API inventory")
if matches[0].get("digest", "").lower() != expected_digest:
    raise SystemExit("Pulled model manifest digest differs from the reviewed candidate")
if int(matches[0].get("size", -1)) != expected_size:
    raise SystemExit("Pulled model size differs from the reviewed candidate")
print("PASS: exact requested tag, reviewed digest, and size are present; provider settings remain unchanged and no inference was run")
PY_MODEL_PULL
  exit 0
fi

(( confirm_policy == 1 )) || stop "Apply requires --confirm-netbird-policy after verifying authorized allow and unauthorized deny rules in the actual NetBird management policy."
(( confirm_firewall == 1 )) || stop "Apply requires --confirm-public-port-firewall-review after verifying public-interface denial and Docker firewall behavior."
printf '\nOperator attestations: NetBird ACL reviewed; host public-interface TCP/11434 denial reviewed.\n'
printf 'These management-plane and external-peer checks are not machine-verified by this helper.\n'

say "Apply only the canonical Ollama Compose service"
# Preserve the currently running application/database identities as a guard. The
# targeted Compose invocation never includes --remove-orphans or destructive actions.
web_before="$web_id"
db_before="$db_id"
(cd "$ROOT_DIR" && docker compose --profile local-ai --project-name "$project" -f "$COMPOSE_FILE" up -d --no-deps ollama)

ollama_ids="$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ollama')"
[[ "$(wc -w <<<"$ollama_ids")" -eq 1 ]] || stop "Expected exactly one running Ollama service after apply."
ollama_id="${ollama_ids//[$'\t\r\n ']/}"
[[ "$(docker inspect --format '{{.State.Status}}' "$ollama_id")" == running ]] || stop "Ollama service is not running."
[[ "$(docker inspect --format '{{.Config.Image}}' "$ollama_id")" == "ollama/ollama:0.40.22" ]] || stop "Ollama service image does not match the pinned Compose image."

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
  [[ "$health" == healthy ]] && break
  sleep 2
done
[[ "$health" == healthy ]] || stop "Ollama API healthcheck did not become healthy. Provider settings remain unchanged."

web_after="$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=web')"
db_after="$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=db')"
[[ "$web_after" == "$web_before" && "$db_after" == "$db_before" ]] || stop "PostAI web/database container identity changed unexpectedly; stop and review. No rollback or cleanup was attempted."

say "Install the PostAI-only NetBird lifecycle unit"
unit_tmp="$(mktemp /run/postai-ollama-netbird.XXXXXX)"
trap 'rm -f "$unit_tmp"' EXIT
python3 - "$ROOT_DIR/deploy/systemd/postai-ollama-netbird.service.in" "$unit_tmp" "$ROOT_DIR" "$project" <<'PY_UNIT'
import pathlib
import sys
source, target, root, project = sys.argv[1:]
text = pathlib.Path(source).read_text()
text = text.replace("@ROOT_DIR@", root).replace("@PROJECT@", project)
if "@ROOT_DIR@" in text or "@PROJECT@" in text:
    raise SystemExit("Systemd unit template placeholders were not fully resolved")
pathlib.Path(target).write_text(text)
PY_UNIT
chmod 0644 "$unit_tmp"
install -o root -g root -m 0644 "$unit_tmp" "$SYSTEMD_UNIT"
systemctl daemon-reload
systemctl enable --now postai-ollama-netbird.service >/dev/null
systemctl is-active --quiet postai-ollama-netbird.service || stop "PostAI NetBird lifecycle unit did not become active."

printf '\nRESULT=OLLAMA_SERVICE_APPLIED\n'
printf 'provider_selection=unchanged model_download=none web_db_identity=unchanged host_port=NetBird-only\n'
printf 'systemd=PostAI-only unit ordered with existing docker.service and netbird.service\n'
printf 'NetBird ACL and public-interface denial still require independent live peer tests; no readiness claim is made.\n'
