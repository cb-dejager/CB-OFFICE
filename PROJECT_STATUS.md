# PostAI project status

## Local Ollama architecture pivot — implementation in progress

**No live deployment has been performed.** This checkout is on Arena branch `arena/e9a62bf6-postai`, whose supplied parent is `CB-LIVE-PRODUCTION` commit `7d07203ba32a1c666ea145163ef26ac1ebcf2d89`. The owner originally requested a development branch from latest `main`; this session cannot change branches and its checkout has no `origin/main` ref. The current branch/repository source must be reconciled before PR/push. The actual remote visible in this checkout is `cb-dejager/CB-OFFICE`, not the requested `cb-dejager/postai`; no push is authorized to that remote.

### Implemented locally; static checks passed, live gates remain outstanding

- Replaced optional/local-vs-remote Ollama strategy in `compose.yaml` with one canonical pinned `ollama/ollama:0.40.22` service behind a guarded `local-ai` profile, dedicated persistent `postai_ollama` volume, CPU/memory/PID limits, one parallel request/model, bounded queue, and controlled keep-alive. Normal Dokploy Compose deploys will not start Ollama implicitly.
- Added `postai-ai` as an internal Compose network shared by exactly `web` and `ollama`; DB is excluded. Ollama additionally has its own outbound-only model-registry network. Host TCP/11434 is configured to bind only the runtime-discovered `OLLAMA_NETBIRD_IP`; no Ollama Traefik router or wildcard fallback exists. Web uses `http://ollama:11434`. Provider default remains OpenAI.
- Added a reusable NetBird IPv4 resolver and pure Compose/container invariant checks; added Python unit tests for dynamic address matching, public/wrong/stale address rejection, network isolation, exact host binding, persistence, service ownership, failures, lifecycle ordering, and installer command scope. Added a guarded synthetic model-acceptance harness for future post-download NL/DE extraction, repeated/concurrent requests, latency, host memory/swap, container memory, and CPU measurements; it has not been run against any model.
- Added a CBHQ002-specific guarded installer with read-only `--preflight`, explicit `--apply`, and a separate `--pull-model MODEL:TAG` mode gated by fresh capacity, ownership/health, unloaded-model state, reviewed SHA-256 digest/size, and explicit operator attestations. Transfer progress is size-checked and bounded in time; final tag digest/size are verified. `--apply` never downloads a model. No mode edits `/admin`, reads/writes the DB, creates a secondary Compose project, or cleans resources.
- Removed the NetBird sidecar/remote-forwarder from active Compose and `.env.example`. Archived the old deployment and sidecar docs, moved historical one-cb/bootstrap implementations under `scripts/retired/`, and made them immediately exit; compatibility paths also fail with a RETIRED message.

### Not yet complete / not live-verified

- Static checks completed: Python deployment tests, Python compilation, Bash syntax/host-guard checks, typecheck, lint (one pre-existing warning), production build with dummy settings, Drizzle consistency check, asset audit, and production dependency audit passed. Full TypeScript unit suite reports 167 passed, 1 DB-dependent skipped, and 3 existing PDF-render tests fail because Playwright Chromium is absent. Docker Compose is unavailable here; rendered Compose invariants remain CI-only and have not been verified in this workspace.
- Central NetBird ACL and public-interface firewall behavior cannot be verified by repository code. Authorized/unauthorized peer and external Internet negative tests remain mandatory.
- No current CBHQ002 state, Dokploy source path, new NetBird address, capacity snapshot, backup, model pull, inference, `/admin` configuration, app-flow test, or deployment was performed.
- Model acceptance is blocked. Earlier one-cb inference/results do not validate the new local architecture. Keep provider OpenAI and do not select/download a model until fresh CBHQ002 capacity and full synthetic NL/DE acceptance gates pass.
- Branch base and Git remote mismatch prevent honest delivery of a main-based PR. Do not push or open a PR from this session's remote.
