#!/usr/bin/env python3
"""Resolve this host's existing NetBird IPv4 without relying on a fixed peer address."""
from __future__ import annotations

import ipaddress
import json
import re
import subprocess
from typing import Any


class NetBirdAddressError(RuntimeError):
    pass


def _status_address(status: str) -> str:
    """Read only NetBird's connected state and local-address field."""
    connected = any(
        re.match(r"^\s*Daemon\s+status\s*:\s*Connected\s*$", line, re.IGNORECASE)
        for line in status.splitlines()
    )
    if not connected:
        raise NetBirdAddressError("The existing NetBird daemon is not reported Connected")
    for line in status.splitlines():
        match = re.match(r"^\s*NetBird\s+IP\s*:\s*([^\s,]+)", line, re.IGNORECASE)
        if match:
            value = match.group(1).split("/", 1)[0]
            try:
                return str(ipaddress.IPv4Address(value))
            except ipaddress.AddressValueError as exc:
                raise NetBirdAddressError("NetBird reported an invalid local IPv4 address") from exc

    # Some NetBird CLI releases expose a JSON form. Only accept an explicitly named
    # local NetBird address key; never scan arbitrary strings or peer records.
    try:
        document = json.loads(status)
    except (TypeError, json.JSONDecodeError):
        document = None
    if isinstance(document, dict):
        for key in ("netbirdIp", "netbird_ip", "localIp", "local_ip"):
            value = document.get(key)
            if isinstance(value, str):
                value = value.split("/", 1)[0]
                try:
                    return str(ipaddress.IPv4Address(value))
                except ipaddress.AddressValueError as exc:
                    raise NetBirdAddressError("NetBird reported an invalid local IPv4 address") from exc
    raise NetBirdAddressError("NetBird status did not provide its local IPv4 address")


def _interface_for(address_dump: str, expected_ip: str) -> str:
    try:
        interfaces: Any = json.loads(address_dump)
    except (TypeError, json.JSONDecodeError) as exc:
        raise NetBirdAddressError("Could not parse host IPv4 interface inventory") from exc
    if not isinstance(interfaces, list):
        raise NetBirdAddressError("Host IPv4 interface inventory has an unexpected format")

    matches: list[str] = []
    for interface in interfaces:
        if not isinstance(interface, dict):
            continue
        name = interface.get("ifname")
        if not isinstance(name, str) or not name or name == "lo":
            continue
        for info in interface.get("addr_info", []):
            if not isinstance(info, dict) or info.get("family") != "inet":
                continue
            if info.get("local") == expected_ip:
                matches.append(name)
    if len(matches) != 1:
        raise NetBirdAddressError("NetBird local IPv4 is not assigned to exactly one host interface")
    return matches[0]


def resolve_netbird_ipv4(status: str, address_dump: str) -> tuple[str, str]:
    address = _status_address(status)
    parsed = ipaddress.IPv4Address(address)
    if parsed.is_loopback or parsed.is_link_local or parsed.is_multicast or parsed.is_unspecified or parsed.is_global:
        raise NetBirdAddressError("NetBird local IPv4 is not a non-public unicast address")
    interface = _interface_for(address_dump, address)
    return interface, address


def discover_netbird_ipv4() -> tuple[str, str]:
    """Use the installed host NetBird identity and the kernel's assigned addresses."""
    try:
        status = subprocess.run(
            ["netbird", "status"], check=True, capture_output=True, text=True, timeout=10
        ).stdout
        address_dump = subprocess.run(
            ["ip", "-j", "-4", "addr", "show"], check=True, capture_output=True, text=True, timeout=10
        ).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise NetBirdAddressError("Existing NetBird status or host interface inventory is unavailable") from exc
    return resolve_netbird_ipv4(status, address_dump)


if __name__ == "__main__":
    try:
        interface, _address = discover_netbird_ipv4()
    except NetBirdAddressError as error:
        print(f"STOP: {error}", flush=True)
        raise SystemExit(2)
    # This is the local peer address (not a credential); the guarded installer
    # needs it for Compose's exact host bind and for the operator's deployment record.
    print(interface, _address)
