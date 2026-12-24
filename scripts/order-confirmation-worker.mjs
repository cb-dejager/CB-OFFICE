const baseUrl = (process.env.EMAIL_WORKER_URL || process.env.ORDER_CONFIRMATION_WORKER_URL || "http://web:3000").replace(/\/+$/, "");
const endpoints = [
  { path: "/api/cron/order-confirmations", label: "order confirmation" },
  { path: "/api/cron/communications", label: "account/shipment/marketing communication" },
  { path: "/api/cron/shipment-tracking", label: "Deutsche Post shipment tracking" },
];
const secret = process.env.CRON_SECRET?.trim();
const pollIntervalMs = 30_000;
const requestTimeoutMs = 180_000;

if (!secret) {
  console.error("[email-worker] CRON_SECRET is required");
  process.exit(1);
}

let stopping = false;
const activeRequests = new Set();
function stop() {
  stopping = true;
  for (const controller of activeRequests) controller.abort();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeCode(error) {
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    if (/^[a-z0-9_-]{1,48}$/i.test(code)) return code;
  }
  return error?.name === "AbortError" ? "aborted" : "request_failed";
}

async function poll(endpoint) {
  const controller = new AbortController();
  activeRequests.add(controller);
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  timeout.unref?.();
  try {
    const response = await fetch(`${baseUrl}${endpoint.path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn(`[email-worker] ${endpoint.label} endpoint returned HTTP ${response.status}`);
      return;
    }
    const result = await response.json().catch(() => null);
    if (endpoint.path === "/api/cron/shipment-tracking") {
      if (result && typeof result.checked === "number" && result.checked > 0) {
        console.info(`[email-worker] shipment tracking: checked ${result.checked}, updated ${result.updated ?? 0}, notified ${result.notified ?? 0}, skipped ${result.skipped ?? 0}`);
      }
    } else if (result && typeof result.sent === "number" && result.sent > 0) {
      console.info(`[email-worker] marked ${result.sent} ${endpoint.label} email(s) sent`);
    }
  } catch (error) {
    if (!stopping) console.warn(`[email-worker] ${endpoint.label} poll failed: ${safeCode(error)}`);
  } finally {
    clearTimeout(timeout);
    activeRequests.delete(controller);
  }
}

while (!stopping) {
  for (const endpoint of endpoints) {
    if (stopping) break;
    await poll(endpoint);
  }
  if (!stopping) await wait(pollIntervalMs);
}
