#!/usr/bin/env bash
# Read-only wrapper around the canonical CBHQ002 Ollama preflight.
set -Eeuo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'HELP'
Usage: sudo bash scripts/postai-cbhq002-self-check.sh

Runs only the CBHQ002-specific read-only installer preflight. It checks the
existing PostAI Compose source/web/database/persistence, host capacity, existing
NetBird identity/address, and canonical Compose security invariants. No image or
model is pulled; no service, application provider, firewall, NetBird, or database
is changed. Use the dedicated installer with explicit confirmations only after
reviewing its output and the external NetBird/firewall policies.
HELP
  exit 0
fi
exec bash "$SCRIPT_DIR/postai-cbhq002-ollama-install.sh" --preflight
