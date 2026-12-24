# PostAI repository operating instructions

- Preserve the existing PostAI application, PostgreSQL database, Dokploy project, user data, and unrelated services. This work adds only the local Ollama service to the existing PostAI Compose source.
- Use the active Arena branch only. Do not switch branches, create another branch, deploy, merge, or push to a repository that does not match the owner-approved source.
- The one-cb Ollama strategy and the Compose-managed NetBird sidecar are retired. Never contact, configure, install on, or depend on one-cb. Historical scripts/docs are archived and guarded against execution.
- Do not run deployment scripts, `docker compose up`, network/firewall/NetBird changes, host changes, or model downloads unless the owner explicitly directs the specific live action. Repository implementation and static tests do not prove live functionality.
- Do not use `docker compose down`, `--remove-orphans`, prune, volume removal, database reset, host restart, or broad service restart. Preserve live PostAI web/db container and named database volume.
- Do not pull or select a model until fresh capacity and compatibility gates pass. The provider remains OpenAI by default. Do not set/verify Ollama in `/admin` unless the model passes the documented acceptance suite.
- No secrets, access tokens, setup keys, private keys, customer documents, production dumps, or unredacted environment output in Git or logs. Never inspect production database contents or container environment values.
- NetBird connectivity requires CBHQ002's existing host identity. Do not register a peer, install a container VPN client, alter shared NetBird, or reuse another peer's address. Use the guarded host discovery implementation; require an externally reviewed allow/deny ACL and public-interface firewall test before exposing TCP/11434.
- Keep the canonical Compose source under Dokploy/Git. Never create a second `/etc` Compose project. The guarded installer can target only the Compose-owned Ollama service after verifying source ownership and healthy existing PostAI web/db services.
- Update `CHANGELOG.md`, `PROJECT_STATUS.md`, `NEXT_ACTION.md`, and `DEPLOYMENT.md` for completed phases. State remaining live prerequisites explicitly; never report static validation as deployment, security-policy, model-quality, or production readiness.
