import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";

/** Runs the real script against an in-memory stand-in for the NetBird management API. */
async function withNetBird(fn: (run: (...extra: string[]) => Promise<{ code: number; out: string }>, state: State) => Promise<void>) {
  const state: State = { writes: [], providers: [], policies: [], endpoint: "brave-otter.proxy.example.test" };
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const send = (body: unknown) => res.end(JSON.stringify(body));
      if (req.headers.authorization !== "Token test-token") return void res.writeHead(401).end("no");
      const path = req.url ?? "";
      if (req.method === "POST") {
        const body = { id: `id-${state.writes.length}`, ...JSON.parse(raw) };
        state.writes.push({ path, body });
        if (path.endsWith("/providers")) state.providers.push(body);
        if (path.endsWith("/policies")) state.policies.push(body);
        return send(body);
      }
      if (path === "/api/groups") return send([{ id: "g1", name: "network-agent" }, { id: "g0", name: "All" }]);
      if (path === "/api/agent-network/settings") return send({ endpoint: state.endpoint });
      if (path === "/api/agent-network/providers") return send(state.providers);
      if (path === "/api/agent-network/policies") return send(state.policies);
      if (path === "/api/reverse-proxies/clusters") return send([{ address: "proxy.example.test", online: true, private: true }]);
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const run = (...extra: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        ["scripts/netbird-agent-network-ollama.mjs", "--upstream", "http://100.64.0.10:11434", "--model", "qwen3:1.7b", "--group", "network-agent", ...extra],
        { env: { ...process.env, NETBIRD_API_URL: url, NETBIRD_TOKEN: "test-token" } },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, out: stdout + stderr }),
      );
    });
  try {
    await fn(run, state);
  } finally {
    server.close();
  }
}

interface State {
  writes: { path: string; body: Record<string, unknown> }[];
  providers: Record<string, unknown>[];
  policies: Record<string, unknown>[];
  endpoint: string;
}

describe("NetBird Agent Network setup for Ollama", () => {
  it("only plans by default", () =>
    withNetBird(async (run, state) => {
      const result = await run();
      assert.equal(result.code, 0, result.out);
      assert.match(result.out, /nothing changed/);
      assert.equal(state.writes.length, 0);
    }));

  it("creates one provider and one policy, and nothing on a second run", () =>
    withNetBird(async (run, state) => {
      assert.equal((await run("--apply")).code, 0);
      assert.deepEqual(state.writes.map((w) => w.path), ["/api/agent-network/providers", "/api/agent-network/policies"]);
      assert.deepEqual(state.policies[0].source_groups, ["g1"]);
      assert.deepEqual(state.policies[0].destination_provider_ids, [state.providers[0].id]);
      const again = await run("--apply");
      assert.match(again.out, /Already configured/);
      assert.equal(state.writes.length, 2);
    }));

  it("refuses the All group and an unrequested permanent endpoint", () =>
    withNetBird(async (run, state) => {
      assert.equal((await run("--group", "All", "--apply")).code, 2);
      state.endpoint = "";
      const result = await run("--apply");
      assert.equal(result.code, 2);
      assert.match(result.out, /--proxy-address proxy\.example\.test/);
      assert.equal(state.writes.length, 0);
    }));

  it("does not overwrite a provider that differs", () =>
    withNetBird(async (run, state) => {
      state.providers.push({ id: "p", name: "Ollama", upstream_url: "http://100.64.0.99:11434", models: [] });
      assert.equal((await run("--apply")).code, 2);
      assert.equal(state.writes.length, 0);
    }));
});
