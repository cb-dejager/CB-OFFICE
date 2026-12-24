from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from netbird_address import NetBirdAddressError, resolve_netbird_ipv4
from ollama_deployment_checks import (
    DeploymentValidationError,
    validate_compose_config,
    validate_container,
)


class NetBirdAddressTests(unittest.TestCase):
    def setUp(self) -> None:
        self.status = "Daemon status: Connected\nNetBird IP: 100.93.14.27/16\n"
        self.addresses = json.dumps([
            {"ifname": "lo", "addr_info": [{"family": "inet", "local": "127.0.0.1"}]},
            {"ifname": "wt9", "addr_info": [{"family": "inet", "local": "100.93.14.27", "prefixlen": 16}]},
            {"ifname": "eth0", "addr_info": [{"family": "inet", "local": "198.51.100.10", "prefixlen": 24}]},
        ])

    def test_discovers_runtime_reported_address_without_fixed_peer_assumption(self) -> None:
        self.assertEqual(resolve_netbird_ipv4(self.status, self.addresses), ("wt9", "100.93.14.27"))

    def test_rejects_disconnected_existing_peer(self) -> None:
        with self.assertRaisesRegex(NetBirdAddressError, "not reported Connected"):
            resolve_netbird_ipv4("Daemon status: Disconnected\nNetBird IP: 100.93.14.27", self.addresses)

    def test_rejects_public_address_even_when_reported_by_status(self) -> None:
        status = "Daemon status: Connected\nNetBird IP: 8.8.8.8"
        addresses = json.dumps([{"ifname": "eth0", "addr_info": [{"family": "inet", "local": "8.8.8.8"}]}])
        with self.assertRaisesRegex(NetBirdAddressError, "non-public"):
            resolve_netbird_ipv4(status, addresses)

    def test_rejects_stale_or_unassigned_address(self) -> None:
        with self.assertRaisesRegex(NetBirdAddressError, "not assigned"):
            resolve_netbird_ipv4(self.status, json.dumps([]))

    def test_rejects_ambiguous_duplicate_assignment(self) -> None:
        duplicate = json.loads(self.addresses)
        duplicate.append({"ifname": "wt10", "addr_info": [{"family": "inet", "local": "100.93.14.27"}]})
        with self.assertRaisesRegex(NetBirdAddressError, "exactly one"):
            resolve_netbird_ipv4(self.status, json.dumps(duplicate))


class OllamaComposeValidationTests(unittest.TestCase):
    def valid_config(self) -> dict:
        return {
            "services": {
                "web": {
                    "networks": {"postai-internal": {}, "postai-ai": {}, "dokploy-network": {}},
                    "environment": {"OLLAMA_BASE_URL": "http://ollama:11434", "AI_PROVIDER": "openai"},
                },
                "db": {"networks": {"postai-internal": {}}, "volumes": [
                    {"type": "volume", "source": "postai_pgdata", "target": "/var/lib/postgresql/data"}
                ]},
                "ollama": {
                    "image": "ollama/ollama:0.40.22",
                    "profiles": ["local-ai"],
                    "networks": {"postai-ai": {}, "ollama-egress": {}},
                    "ports": [{"target": 11434, "published": "11434", "host_ip": "100.93.14.27", "protocol": "tcp"}],
                    "volumes": [{"type": "volume", "source": "postai_ollama", "target": "/root/.ollama"}],
                    "environment": {"OLLAMA_NUM_PARALLEL": "1", "OLLAMA_MAX_LOADED_MODELS": "1", "OLLAMA_MAX_QUEUE": "1", "OLLAMA_KEEP_ALIVE": "5m"},
                    "cpus": 1.0, "mem_limit": "2g", "pids_limit": 256,
                },
                "worker": {"networks": {"postai-internal": {}}},
            },
            "networks": {"postai-ai": {"internal": True}},
            "volumes": {"postai_ollama": {}, "postai_pgdata": {}},
        }

    def test_accepts_expected_private_topology_and_keeps_openai_default(self) -> None:
        validate_compose_config(self.valid_config(), "100.93.14.27")

    def test_rejects_wildcard_or_public_bind(self) -> None:
        config = self.valid_config()
        config["services"]["ollama"]["ports"][0]["host_ip"] = "0.0.0.0"
        with self.assertRaisesRegex(DeploymentValidationError, "host binding"):
            validate_compose_config(config, "100.93.14.27")

    def test_rejects_public_discovery_value_even_if_compose_matches_it(self) -> None:
        config = self.valid_config()
        config["services"]["ollama"]["ports"][0]["host_ip"] = "8.8.8.8"
        with self.assertRaisesRegex(DeploymentValidationError, "must not be public"):
            validate_compose_config(config, "8.8.8.8")

    def test_accepts_compose_json_network_lists(self) -> None:
        config = self.valid_config()
        for service in config["services"].values():
            service["networks"] = list(service["networks"])
        validate_compose_config(config, "100.93.14.27")

    def test_rejects_database_joining_inference_network(self) -> None:
        config = self.valid_config()
        config["services"]["db"]["networks"]["postai-ai"] = {}
        with self.assertRaisesRegex(DeploymentValidationError, "database must not"):
            validate_compose_config(config, "100.93.14.27")

    def test_rejects_another_service_joining_inference_network(self) -> None:
        config = self.valid_config()
        config["services"]["worker"]["networks"]["postai-ai"] = {}
        with self.assertRaisesRegex(DeploymentValidationError, "Only PostAI web"):
            validate_compose_config(config, "100.93.14.27")

    def test_rejects_unbounded_concurrency_or_resources(self) -> None:
        config = self.valid_config()
        config["services"]["ollama"]["environment"]["OLLAMA_NUM_PARALLEL"] = "2"
        with self.assertRaisesRegex(DeploymentValidationError, "one parallel"):
            validate_compose_config(config, "100.93.14.27")
        config = self.valid_config()
        config["services"]["ollama"]["mem_limit"] = "3g"
        with self.assertRaisesRegex(DeploymentValidationError, "at most 1 CPU, 2 GiB RAM"):
            validate_compose_config(config, "100.93.14.27")

    def test_rejects_remote_netbird_sidecar(self) -> None:
        config = self.valid_config()
        config["services"]["netbird"] = {"networks": {"postai-internal": {}}}
        with self.assertRaisesRegex(DeploymentValidationError, "External NetBird"):
            validate_compose_config(config, "100.93.14.27")


class OllamaContainerOwnershipTests(unittest.TestCase):
    def valid_container(self) -> tuple:
        return (
            "postai-live",
            "postai-live",
            "100.93.14.27",
            {"11434/tcp": [{"HostIp": "100.93.14.27", "HostPort": "11434"}]},
            {"com.docker.compose.project": "postai-live", "com.docker.compose.service": "ollama"},
            [{"Type": "volume", "Name": "postai-live_postai_ollama", "Destination": "/root/.ollama"}],
            {"postai-live_postai-ai": {}, "postai-live_ollama-egress": {}},
        )

    def test_accepts_owned_container_with_netbird_only_port_and_named_volume(self) -> None:
        validate_container(*self.valid_container())

    def test_rejects_container_owned_by_another_compose_project(self) -> None:
        args = list(self.valid_container())
        args[4] = {"com.docker.compose.project": "other-app", "com.docker.compose.service": "ollama"}
        with self.assertRaisesRegex(DeploymentValidationError, "not owned"):
            validate_container(*args)

    def test_rejects_extra_or_wildcard_binding(self) -> None:
        args = list(self.valid_container())
        args[3] = {"11434/tcp": [{"HostIp": "0.0.0.0", "HostPort": "11434"}]}
        with self.assertRaisesRegex(DeploymentValidationError, "TCP/11434 only"):
            validate_container(*args)

    def test_rejects_mapping_from_unexpected_container_port(self) -> None:
        args = list(self.valid_container())
        args[3] = {"9000/tcp": [{"HostIp": "100.93.14.27", "HostPort": "11434"}]}
        with self.assertRaisesRegex(DeploymentValidationError, "TCP/11434 only"):
            validate_container(*args)

    def test_rejects_missing_persistent_ollama_volume(self) -> None:
        args = list(self.valid_container())
        args[5] = []
        with self.assertRaisesRegex(DeploymentValidationError, "persistent volume"):
            validate_container(*args)


class InstallerSafetyTests(unittest.TestCase):
    def test_systemd_lifecycle_is_ordered_and_scoped_to_postai_ollama(self) -> None:
        unit = (ROOT / "deploy/systemd/postai-ollama-netbird.service.in").read_text()
        lifecycle = (ROOT / "scripts/postai-cbhq002-ollama-lifecycle.sh").read_text()
        self.assertIn("After=network-online.target docker.service netbird.service", unit)
        self.assertIn("PartOf=docker.service netbird.service", unit)
        self.assertIn("postai-cbhq002-ollama-lifecycle.sh --start", unit)
        self.assertIn("netbird_address.py", lifecycle)
        self.assertIn("postai_pgdata", lifecycle)
        self.assertIn("up -d --no-deps --pull never ollama", lifecycle)
        self.assertIn('docker stop "$cid"', lifecycle)
        self.assertIn("Refusing to stop an Ollama container from another source checkout", lifecycle)
        self.assertNotIn("docker compose down", lifecycle)
        self.assertNotIn("ollama pull", lifecycle)

    def test_model_acceptance_harness_is_synthetic_and_never_downloads_or_activates(self) -> None:
        harness = (ROOT / "scripts/ollama-model-acceptance.py").read_text()
        self.assertIn("FICTIEVE FACTUUR", harness)
        self.assertIn("FIKTIVE RECHNUNG", harness)
        self.assertIn("/api/tags", harness)
        self.assertIn("/api/chat", harness)
        self.assertNotIn("ollama pull", harness)
        self.assertNotIn("api/admin", harness)
        self.assertIn("ThreadPoolExecutor(max_workers=2)", harness)
        self.assertIn("container_memory_peak", harness)

    def test_apply_stays_scoped_and_pull_mode_is_digest_size_gated(self) -> None:
        script = (ROOT / "scripts/postai-cbhq002-ollama-install.sh").read_text()
        self.assertIn("up -d --no-deps ollama", script)
        executable = "\n".join(line.split("#", 1)[0] for line in script.splitlines())
        self.assertNotRegex(executable, r"docker\s+compose[^\n]*--remove-orphans")
        self.assertNotRegex(executable, r"docker\s+compose[^\n]*\bdown\b")
        self.assertNotRegex(executable, r"docker\s+(?:volume|network)\s+rm")
        self.assertNotIn("docker compose down", executable)
        self.assertIn("--pull-model", script)
        self.assertIn("--confirm-model-pull", script)
        self.assertIn('base + "/api/pull"', script)
        self.assertIn("sum(layer_sizes.values()) > expected_size", script)
        self.assertIn("time.monotonic() + 1800", script)
        self.assertIn("--expected-digest", script)
        self.assertIn("--expected-size-bytes", script)
        self.assertIn("matches[0].get(\"digest\", \"\").lower()", script)
        self.assertIn("1610612736", script)
        self.assertNotIn("api/admin", script)
        self.assertIn("MIN_AVAILABLE_KIB", script)
        self.assertIn("--confirm-netbird-policy", script)
        self.assertIn("--confirm-public-port-firewall-review", script)


if __name__ == "__main__":
    unittest.main()
