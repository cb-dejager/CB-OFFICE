# PostAI local Ollama deployment — CBHQ002

**Architecture pivot state: implementation only; not deployed or live-verified.** The previous one-cb remote Ollama plan is retired. This document describes a new, independent Ollama container in PostAI's canonical Compose source on CBHQ002. No production service, database, volume, NetBird peer, firewall, model, or provider has been changed by this repository work.

## Owner's architecture and boundaries

- Reuse the existing PostAI application, healthy web/db services, production database, Dokploy project, and current CBHQ002 host NetBird identity.
- Do not contact or depend on one-cb, its Ollama, models, address, service, or storage.
- Do not start another NetBird peer/container, change shared VPN infrastructure, or touch another project. No external Ollama URL is part of the new path.
- `compose.yaml` is the only deployment definition. The installer refuses a second Compose checkout or project and never writes an `/etc` Compose file.
- No model has been selected or downloaded. `AI_PROVIDER` defaults to `openai`; nothing activates Ollama automatically.

The former deployment prose and one-cb scripts remain in `docs/archive/` and `scripts/retired/` as historical evidence. Archived scripts now exit immediately; their old code cannot run. Root-level compatibility stubs print `RETIRED` and exit nonzero. Do not follow old one-cb/remote-NetBird steps.

## Canonical topology

- `ollama`: pinned `ollama/ollama:0.40.22`, CPU-only, capped by Compose CPU/memory/PID limits, one parallel request, one loaded model, bounded queue, and explicit `OLLAMA_KEEP_ALIVE` (default `5m`). The model data path is the dedicated persistent `postai_ollama` named volume. It is behind the `local-ai` profile so ordinary Dokploy web/app deploys cannot start it before the guarded live preflight; only the guarded installer explicitly targets that profile.
- `postai-ai`: internal Docker network shared by exactly `web` and `ollama`. PostgreSQL and the worker do not join it. The web app addresses Ollama only as `http://ollama:11434` using Compose DNS.
- `ollama-egress`: separate outbound bridge connected only to Ollama for registry/model downloads. It is not shared with web/database. Ollama has no Traefik labels or proxy route.
- The only host publication is TCP/11434. With the `local-ai` profile inactive, harmless Compose rendering defaults that dormant binding to loopback so normal Dokploy deployments need no new environment value; it is never a public fallback. The guarded installer/lifecycle always overrides it with the actual local NetBird IPv4, verifies it against the connected local daemon and assigned host interface, and the active-service validator rejects loopback and any non-NetBird binding.
- Existing `postai-internal`, database persistence, app ingress, OCR, mail worker, payments, and other PostAI flows remain in the Compose source.

The installer supports read-only `--preflight`, explicit service-only `--apply`, and a distinct, digest/size-pinned `--pull-model MODEL:TAG` mode. Apply requires explicit operator attestations for NetBird access policy and public-interface firewall review. It targets only `docker compose up -d --no-deps ollama`; no mode runs `down`, prune, `--remove-orphans`, migrations, provider-setting changes, or DB commands. Model downloads require separate explicit confirmation and the same access-policy attestations. A running PostAI web/db pair and a named persistent PostAI DB volume are mandatory preconditions.

## NetBird, port exposure, and restart behavior

The host's existing NetBird daemon must report connected and its actual IPv4 must be present on exactly one host interface. An address reported by another peer, a manually copied value, a public/global address, a missing address, or an ambiguous interface is rejected. No peer registration or VPN setup key is used.

Binding the Docker publication to a non-public NetBird address is necessary but **does not prove NetBird ACL enforcement**. Before apply, an authorized operator must review the actual central NetBird policy and verify:

1. permitted peer groups can reach CBHQ002 TCP/11434;
2. unauthorized peers are denied;
3. public-interface TCP/11434 is denied, accounting for Docker's packet-filter/NAT behavior (do not assume UFW alone governs published Docker ports);
4. no wildcard or public host binding exists.

The helper cannot log into the NetBird management plane or prove external-peer policy. It prints that limitation and requires explicit confirmation flags. After apply, perform live authorized and unauthorized peer tests plus an external/public-interface negative test before claiming the security boundary works. Do not modify shared firewall or VPN rules automatically.

The publication always names the exact detected host address; there is no fallback to `0.0.0.0`. The guarded apply installs a dedicated PostAI systemd lifecycle unit from the versioned template. It orders service start after the existing `docker.service` and `netbird.service`, and is `PartOf` both: a NetBird or Docker restart stops only the Ollama container and reruns the host-guarded start hook after those services return. The hook rediscovers the address, rechecks resource/source/project/volume gates, validates Compose, and starts only Ollama without pulling an image/model. Docker may also attempt its container restart policy while the NetBird address is unavailable; an exact-address bind can only fail closed, never widen to a wildcard. If NetBird is disconnected or the address is absent, Ollama remains unavailable until the existing peer is healthy. Verify the bound host IP and healthcheck after restart; never retry with a wildcard or a hard-coded peer address. No NetBird unit/configuration or shared VPN state is modified.

`OLLAMA_NETBIRD_IP` must be configured in the existing Dokploy environment from the value discovered by the preflight before a regular Dokploy Compose redeploy. The guarded installer discovers and exports the value for its own invocation but does not edit Dokploy settings or any `.env` file. Re-run discovery after any NetBird identity/address change.

## Guarded host installer

From the **actual official PostAI GitHub/Dokploy Compose checkout** on CBHQ002, first review the script and then run read-only preflight:

```bash
sudo bash scripts/postai-cbhq002-ollama-install.sh --preflight
```

It verifies host identity, repository origin, the Compose source path attached to the running app, exactly one healthy existing web/db pair, DB named persistence, current NetBird address/interface, RAM/swap/CPU/disk/load thresholds, no pre-existing host listener on 11434, and rendered Compose invariants. It reads no container environment values, database contents, or secrets. It does not pull images/models or change state. Thresholds are at least 3.5 GiB available RAM, 512 MiB free swap, 10 GiB free Docker storage, two CPU threads, and load below 0.75 per CPU thread. Failure stops before apply.

Apply only after owner review and independent NetBird/firewall verification:

```bash
sudo bash scripts/postai-cbhq002-ollama-install.sh --apply \
  --confirm-netbird-policy \
  --confirm-public-port-firewall-review
```

The script repeats all preflights. The output includes the dynamically discovered host NetBird IPv4; copy that value only into the existing Dokploy `OLLAMA_NETBIRD_IP` environment setting as needed. Never substitute the historic one-cb address. Apply pulls the pinned Ollama **container image** if needed but does not pull a model. It verifies image pin, service/project labels, exact TCP bind, dedicated model volume, AI-network attachment, healthcheck, and unchanged web/db container IDs. It installs only the versioned PostAI systemd unit for Docker/NetBird lifecycle ordering. The application provider is left untouched.

Only after an owner-reviewed model candidate and fresh resource gates, the same guarded installer can pull an explicitly named model tag. Supply the reviewed exact Ollama manifest digest and expected artifact size in bytes. It repeats all host, source, project, NetBird, CPU/RAM/swap/disk/load gates; requires explicit download confirmation and access-policy attestations; limits the artifact to 1.5 GiB while preserving 10 GiB free Docker storage; checks the local API/model is unloaded; and verifies the installed tag has the exact approved digest. An already-installed exact digest returns `MODEL_ALREADY_PRESENT` without redownloading. Example syntax (do not substitute a model until selected/approved):

```bash
sudo bash scripts/postai-cbhq002-ollama-install.sh --pull-model MODEL:TAG \
  --expected-digest sha256:REVIEWED_DIGEST --expected-size-bytes REVIEWED_SIZE \
  --confirm-model-pull --confirm-netbird-policy --confirm-public-port-firewall-review
```

Then, with the already-installed candidate, run the bounded synthetic acceptance harness:

```bash
sudo python3 scripts/ollama-model-acceptance.py MODEL:TAG --repeats 2
```

The harness performs Dutch/German sender/amount/date extraction, repeated and two-way concurrent requests, records latency, host RAM/swap, swap traffic, container memory, and CPU, and never logs generated document text. It downloads nothing and does not update provider settings. Any failure, below-1-GiB post-run available RAM, or below-256-MiB free swap blocks acceptance. This small fixture suite is not a substitute for the additional PDF OCR, image/form, full letter-flow, admin-verification, provider-failure, peer-policy, and recovery tests listed below.

**Current live deployment prerequisites are unverified:** this change still needs review/merge through the approved repository and rollout through the existing Dokploy source after source ownership is confirmed. The installer intentionally refuses to run from an unrelated checkout. No script in this repository has been run against CBHQ002 as part of this implementation.

## Model acceptance and PostAI integration gates

The previous `qwen3:1.7b` test on one-cb is irrelevant to this new architecture. No production model may be selected/downloaded until CBHQ002's fresh capacity gate and a reviewed candidate/version/digest/license decision pass. Keep model acceptance separate from installing the Ollama service.

Before setting `OLLAMA_MODEL` or selecting Ollama in `/admin`, evaluate a small text-only model against synthetic Dutch and German document text (OCR runs before inference):

- schema-valid structured output; sender, amount, and date correctness;
- repeated requests and measured end-to-end latency;
- host RAM/swap and container memory, CPU saturation, and model unload/keep-alive behavior;
- parallel document-flow behavior, including single-flight rejection/queue behavior;
- PDF OCR, image/form extraction, Dutch and German letter flows, admin verification, and fail-closed provider errors.

Stop at the first quality/resource/concurrency failure. Keep OpenAI as the alternative. Configure the selected model only through the existing protected settings and `/admin` verification after acceptance. No customer document is an acceptance fixture. Static checks and the simple earlier JSON probe are not model or production acceptance.

## Rollback

1. If Ollama is selected later, revert provider selection in `/admin` first and confirm existing OpenAI readiness; do not change database data.
2. Stop/reconcile only the Ollama service using the reviewed official Compose source, after verifying the exact PostAI project and backups. Do not remove `postai_ollama` or the existing `postai_pgdata` volume as an automatic rollback.
3. Restore the previous approved Compose deployment source/version through Dokploy; preserve and verify web/db health and DB identity. Do not use `down`, `--remove-orphans`, prune, or volume cleanup.
4. Separately review the NetBird ACL and port firewall. Do not modify shared rules as part of an application rollback without explicit authorization.

## Security review and known blockers

- Positive static properties: pinned image; no model or secret in source; only web+Ollama on the internal AI network; db excluded; private egress separated; no proxy router; host port explicitly bound to runtime-discovered non-public local NetBird IPv4; PostAI provider defaults to OpenAI; dedicated named model storage and resource bounds.
- Not statically provable: central NetBird allow/deny policy, Docker-vs-host firewall behavior from public networks, authorized/unauthorized peer reachability, NetBird restart timing on the actual host, source checkout matching Dokploy, and persistence/health after deployment. These require read-only host inspection and approved live tests.
- Do not claim deployment or live functionality until all live gates, model acceptance, existing app flow checks, and recovery/backup checks pass.
- Existing `SERVER_INVENTORY.md` has historic snapshots only; verify all host, Dokploy, backup, resource, network, and app facts at deployment time.
