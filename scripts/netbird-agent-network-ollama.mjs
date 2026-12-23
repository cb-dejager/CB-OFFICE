#!/usr/bin/env node
/**
 * Connects a private Ollama to NetBird Agent Network and lets ONE NetBird group use it.
 * Default: read-only plan. Nothing is written without --apply. Never updates or deletes.
 */
import { parseArgs } from "node:util";

const HELP = `Usage:
  NETBIRD_API_URL=https://netbird.example.com NETBIRD_TOKEN=... \\
  node scripts/netbird-agent-network-ollama.mjs \\
    --upstream http://<ollama-netbird-ip>:11434 --model <tag> [--model <tag>] --group <netbird group> [--apply]

  --proxy-address <cluster>  only for the first-time setup; the endpoint it creates cannot be changed later
  --name <name>              provider name (default "Ollama")`;

const { values: args } = parseArgs({
  options: {
    upstream: { type: "string" },
    model: { type: "string", multiple: true },
    group: { type: "string" },
    name: { type: "string", default: "Ollama" },
    "proxy-address": { type: "string" },
    apply: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };

async function main() {
  if (args.help) return console.log(HELP);
  const token = process.env.NETBIRD_TOKEN?.trim();
  const base = process.env.NETBIRD_API_URL?.trim();
  if (!token || !base || !args.upstream || !args.model?.length || !args.group) stop(`Missing input.\n${HELP}`);

  const api = new URL(base);
  if (api.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(api.hostname)) {
    stop("NETBIRD_API_URL must use https; the token would travel unencrypted.");
  }
  const upstream = new URL(args.upstream);
  if (!["http:", "https:"].includes(upstream.protocol) || upstream.username || upstream.password || upstream.pathname !== "/") {
    stop("--upstream must be a plain http(s) base URL without path or credentials.");
  }

  async function call(method, path, body) {
    const response = await fetch(new URL(path, api), {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) stop(`${method} ${path} failed with ${response.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }

  // Read everything first, so that a problem is found before anything is written.
  const groups = await call("GET", "/api/groups");
  const group = groups.find((entry) => entry.name === args.group);
  if (!group) stop(`Group "${args.group}" does not exist. Create it and add only the agent's device.`);
  if (group.name === "All") stop('Refusing group "All": every peer would get access.');

  const settings = await call("GET", "/api/agent-network/settings");
  const providers = await call("GET", "/api/agent-network/providers");
  const policies = await call("GET", "/api/agent-network/policies");

  if (!settings.endpoint && !args["proxy-address"]) {
    const clusters = await call("GET", "/api/reverse-proxies/clusters");
    const usable = clusters.filter((c) => c.online && c.private).map((c) => c.address);
    stop(usable.length
      ? `Agent Network is not set up yet. Rerun with --proxy-address ${usable.join(" or ")}`
      : "No online private reverse proxy. Set NB_PROXY_PRIVATE=true on the proxy first.");
  }

  const wanted = upstream.origin;
  let provider = providers.find((entry) => entry.name === args.name);
  if (provider) {
    const models = (provider.models ?? []).map((m) => m.id);
    if (new URL(provider.upstream_url).origin !== wanted || args.model.some((m) => !models.includes(m))) {
      stop(`Provider "${args.name}" exists with another upstream or model list. Change it in the dashboard.`);
    }
  }
  const policyName = `${group.name} -> ${args.name}`;
  const policy = policies.find((entry) => entry.name === policyName);
  if (policy && !(provider && policy.enabled !== false
    && policy.source_groups.length === 1 && policy.source_groups[0] === group.id
    && policy.destination_provider_ids.includes(provider.id))) {
    stop(`Policy "${policyName}" exists but does not match. Check it in the dashboard.`);
  }

  const plan = [
    !settings.endpoint && `create the account endpoint under ${args["proxy-address"]} (permanent)`,
    !provider && `create provider "${args.name}" -> ${wanted} with models ${args.model.join(", ")}`,
    !policy && `create policy "${policyName}" (only group "${group.name}")`,
  ].filter(Boolean);

  if (!plan.length) console.log("Already configured; nothing to change.");
  else console.log(`${args.apply ? "Applying" : "Plan (nothing changed, add --apply)"}:\n- ${plan.join("\n- ")}`);
  if (!args.apply && plan.length) return;

  let endpoint = settings.endpoint;
  if (!endpoint) {
    endpoint = (await call("POST", "/api/agent-network/settings", { proxy_address: args["proxy-address"] })).endpoint;
  }
  provider ??= await call("POST", "/api/agent-network/providers", {
    provider_id: "custom",
    name: args.name,
    upstream_url: wanted,
    api_key: "ollama-has-no-auth", // Required by NetBird; Ollama ignores it.
    models: args.model.map((id) => ({ id, input_per_1k: 0, output_per_1k: 0 })),
    metadata_disabled: true,
    enabled: true,
  });
  if (!policy) {
    await call("POST", "/api/agent-network/policies", {
      name: policyName,
      enabled: true,
      source_groups: [group.id],
      destination_provider_ids: [provider.id],
    });
  }
  console.log(`\nTest from a device in group "${group.name}":
curl https://${endpoint}/v1/chat/completions -H "Content-Type: application/json" \\
  -d '{"model":"${args.model[0]}","messages":[{"role":"user","content":"Antworte mit OK"}]}'`);
}

main().catch((error) => {
  console.error(`STOP: ${error instanceof Stop ? error.message : `${error.message} ${error.cause?.code ?? ""}`}`);
  process.exitCode = 2;
});
