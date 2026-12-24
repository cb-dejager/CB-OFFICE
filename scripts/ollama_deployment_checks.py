#!/usr/bin/env python3
"""Pure validation helpers shared by the guarded installer and CI tests."""
from __future__ import annotations

from typing import Any
import ipaddress

PINNED_OLLAMA_IMAGE = "ollama/ollama:0.40.22"
OLLAMA_DNS_URL = "http://ollama:11434"


class DeploymentValidationError(ValueError):
    pass


def _logical_network(name: str) -> str:
    # Compose may prefix network resource names with the project. Logical labels
    # in config JSON remain unprefixed; accept either representation.
    return name.rsplit("_", 1)[-1]


def _network_names(value: Any) -> set[str]:
    if isinstance(value, dict):
        return set(value)
    if isinstance(value, list):
        return {item for item in value if isinstance(item, str)}
    return set()


def _memory_bytes(value: Any) -> int:
    text = str(value).strip().lower()
    multipliers = {"b": 1, "k": 1024, "kb": 1024, "m": 1024**2, "mb": 1024**2,
                   "g": 1024**3, "gb": 1024**3, "t": 1024**4, "tb": 1024**4}
    import re
    match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*(b|k|kb|m|mb|g|gb|t|tb)?", text)
    if not match:
        raise DeploymentValidationError("Ollama memory limit is not a supported byte size")
    amount, unit = match.groups()
    return int(float(amount) * multipliers.get(unit or "b", 1))


def validate_compose_config(config: dict[str, Any], expected_netbird_ip: str) -> None:
    services = config.get("services")
    networks = config.get("networks")
    volumes = config.get("volumes")
    if not isinstance(services, dict) or not isinstance(networks, dict) or not isinstance(volumes, dict):
        raise DeploymentValidationError("Compose config is missing services, networks, or volumes")
    web, db, ollama = services.get("web"), services.get("db"), services.get("ollama")
    if not all(isinstance(item, dict) for item in (web, db, ollama)):
        raise DeploymentValidationError("Canonical web, db, and ollama services are required")
    if ollama.get("image") != PINNED_OLLAMA_IMAGE:
        raise DeploymentValidationError("Ollama image must remain pinned to the reviewed version")
    if ollama.get("profiles") != ["local-ai"]:
        raise DeploymentValidationError("Ollama must use the explicit local-ai profile so normal PostAI deploys cannot bypass the guarded preflight")
    labels = ollama.get("labels") or {}
    label_text = str(labels)
    if "traefik" in label_text.lower() or "router" in label_text.lower():
        raise DeploymentValidationError("Ollama must not have a proxy router")

    host_networks = _network_names(web.get("networks"))
    db_networks = _network_names(db.get("networks"))
    ollama_networks = _network_names(ollama.get("networks"))
    if "postai-ai" not in host_networks or "postai-ai" not in ollama_networks:
        raise DeploymentValidationError("PostAI web and Ollama must share postai-ai")
    if "postai-ai" in db_networks:
        raise DeploymentValidationError("PostAI database must not join the AI network")
    ai_members = {name for name, service in services.items() if "postai-ai" in _network_names(service.get("networks"))}
    if ai_members != {"web", "ollama"}:
        raise DeploymentValidationError("Only PostAI web and Ollama may join postai-ai")
    if ollama_networks != {"postai-ai", "ollama-egress"}:
        raise DeploymentValidationError("Ollama may use only postai-ai and its dedicated egress network")
    if "ollama-egress" in _network_names(web.get("networks")) or "ollama-egress" in db_networks:
        raise DeploymentValidationError("Only Ollama may join its model-download egress network")
    if networks.get("postai-ai", {}).get("internal") is not True:
        raise DeploymentValidationError("postai-ai must be an internal Docker network")

    try:
        parsed_host_ip = ipaddress.IPv4Address(expected_netbird_ip)
    except ipaddress.AddressValueError as exc:
        raise DeploymentValidationError("NetBird bind must be a valid IPv4 address") from exc
    if parsed_host_ip.is_global or parsed_host_ip.is_loopback or parsed_host_ip.is_link_local or parsed_host_ip.is_unspecified:
        raise DeploymentValidationError("Ollama bind address must not be public, loopback, or link-local")

    port_rows = ollama.get("ports") or []
    if len(port_rows) != 1:
        raise DeploymentValidationError("Ollama must publish exactly one host port binding")
    port = port_rows[0]
    if (str(port.get("target")) != "11434" or str(port.get("published")) != "11434"
            or port.get("host_ip") != expected_netbird_ip or port.get("protocol", "tcp") != "tcp"):
        raise DeploymentValidationError("Ollama host binding must be TCP/11434 on the discovered NetBird IPv4 only")

    ollama_env = ollama.get("environment") or {}
    if ollama_env.get("OLLAMA_NUM_PARALLEL") != "1" or ollama_env.get("OLLAMA_MAX_LOADED_MODELS") != "1":
        raise DeploymentValidationError("Ollama must be limited to one parallel request and one loaded model")
    if not ollama_env.get("OLLAMA_KEEP_ALIVE"):
        raise DeploymentValidationError("Ollama keep-alive must be explicitly controlled")
    if str(ollama_env.get("OLLAMA_MAX_QUEUE")) != "1":
        raise DeploymentValidationError("Ollama request queue must be bounded to one")
    try:
        cpu_limit = float(ollama.get("cpus", 0))
        memory_limit = _memory_bytes(ollama.get("mem_limit", ""))
        pids_limit = int(ollama.get("pids_limit", 0))
    except (TypeError, ValueError, OverflowError) as exc:
        raise DeploymentValidationError("Ollama resource limits are invalid") from exc
    if not (0 < cpu_limit <= 1.0 and 0 < memory_limit <= 2 * 1024**3 and 0 < pids_limit <= 256):
        raise DeploymentValidationError("Ollama must be bounded to at most 1 CPU, 2 GiB RAM, and 256 PIDs")

    model_mounts = ollama.get("volumes") or []
    if not any(
        isinstance(mount, dict) and mount.get("type") == "volume"
        and mount.get("source") == "postai_ollama" and mount.get("target") == "/root/.ollama"
        for mount in model_mounts
    ):
        raise DeploymentValidationError("Ollama must use the dedicated postai_ollama persistent volume")
    if volumes.get("postai_ollama") is None:
        raise DeploymentValidationError("Dedicated postai_ollama volume definition is missing")
    db_mounts = db.get("volumes") or []
    if not any(
        isinstance(mount, dict) and mount.get("type") == "volume"
        and mount.get("source") == "postai_pgdata" and mount.get("target") == "/var/lib/postgresql/data"
        for mount in db_mounts
    ) or volumes.get("postai_pgdata") is None:
        raise DeploymentValidationError("Existing PostAI database must retain its dedicated postai_pgdata volume")
    if web.get("environment", {}).get("OLLAMA_BASE_URL") != OLLAMA_DNS_URL:
        raise DeploymentValidationError("PostAI must use internal Compose DNS for Ollama")
    if web.get("environment", {}).get("AI_PROVIDER") != "openai":
        raise DeploymentValidationError("Ollama must not be activated automatically as the provider")
    if any(name in services for name in ("netbird", "ollama-remote-forward")):
        raise DeploymentValidationError("External NetBird peer/forwarder services are retired")


def validate_container(project: str, expected_project: str, expected_netbird_ip: str,
                       ports: dict[str, Any], labels: dict[str, Any], mounts: list[dict[str, Any]],
                       networks: dict[str, Any]) -> None:
    if project != expected_project or labels.get("com.docker.compose.project") != expected_project:
        raise DeploymentValidationError("Ollama container is not owned by the existing PostAI Compose project")
    if labels.get("com.docker.compose.service") != "ollama":
        raise DeploymentValidationError("Container is not the Compose-owned ollama service")
    bindings = [row for key, values in ports.items() if key == "11434/tcp" and values for row in values]
    all_bindings = [row for values in ports.values() if values for row in values]
    if len(bindings) != 1 or len(all_bindings) != 1 or bindings[0].get("HostIp") != expected_netbird_ip or bindings[0].get("HostPort") != "11434":
        raise DeploymentValidationError("Ollama must publish TCP/11434 only on the discovered NetBird IPv4")
    if labels.get("com.docker.compose.service") != "ollama" or labels.get("com.docker.compose.project") != expected_project:
        raise DeploymentValidationError("Ollama service ownership labels are invalid")
    if not any(mount.get("Type") == "volume" and mount.get("Destination") == "/root/.ollama"
               and mount.get("Name", "").endswith("postai_ollama") for mount in mounts):
        raise DeploymentValidationError("Ollama persistent volume ownership/mount is invalid")
    logical = {_logical_network(name) for name in networks}
    if logical != {"postai-ai", "ollama-egress"}:
        raise DeploymentValidationError("Ollama has unexpected or missing Docker network attachments")
