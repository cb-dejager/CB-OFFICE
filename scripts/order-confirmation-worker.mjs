const endpoint = `${(process.env.ORDER_CONFIRMATION_WORKER_URL || "http://web:3000").replace(/\/+$/, "")}/api/cron/order-confirmations`;
const secret = process.env.CRON_SECRET?.trim();
const pollIntervalMs = 30_000;
const requestTimeoutMs = 180_000;

if (!secret) {
  console.error("[order-confirmation-worker] CRON_SECRET is required");
  process.exit(1);
}

let stopping = false;
let activeRequest;
process.once("SIGTERM", () => {
  stopping = true;
  activeRequest?.abort();
});
process.once("SIGINT", () => {
  stopping = true;
  activeRequest?.abort();
});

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

async function poll() {
  const controller = new AbortController();
  activeRequest = controller;
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  timeout.unref?.();
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn(`[order-confirmation-worker] endpoint returned HTTP ${response.status}`);
      return;
    }
    const result = await response.json().catch(() => null);
    if (result && typeof result.sent === "number" && result.sent > 0) {
      console.info(`[order-confirmation-worker] marked ${result.sent} order confirmation(s) sent`);
    }
  } catch (error) {
    if (!stopping) console.warn(`[order-confirmation-worker] poll failed: ${safeCode(error)}`);
  } finally {
    clearTimeout(timeout);
    activeRequest = undefined;
  }
}

while (!stopping) {
  await poll();
  if (!stopping) await wait(pollIntervalMs);
}
