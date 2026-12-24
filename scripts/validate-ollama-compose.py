#!/usr/bin/env python3
"""Validate canonical Compose Ollama security and ownership invariants from stdin JSON."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ollama_deployment_checks import validate_compose_config

if len(sys.argv) != 2:
    print("Usage: docker compose config --format json | validate-ollama-compose.py NETBIRD_IPV4", file=sys.stderr)
    raise SystemExit(2)
try:
    config = json.load(sys.stdin)
    validate_compose_config(config, sys.argv[1])
except Exception as error:
    print(f"Compose security validation failed: {error}", file=sys.stderr)
    raise SystemExit(1)
print("PASS: canonical Ollama Compose invariants")
