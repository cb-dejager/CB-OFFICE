// Rolling per-process quotas complement edge rate limits. Each service has its own allowance.
const windows = new Map<string, number[]>();
const limits = { ai: [40, 200], smtp: [10, 80], checkout: [80, 1200], checks: [12, 30], help: [240, 240], scan: [20, 200] };
export function allowCall(service: keyof typeof limits, userId: string) {
  const now = Date.now();
  const after = now - 3600_000;
  for (const [key, events] of windows) if (events[events.length - 1] < after) windows.delete(key);
  const key = `${service}:${userId}`;
  const user = (windows.get(key) || []).filter((time) => time > after);
  const global = (windows.get(service) || []).filter((time) => time > after);
  if (user.length >= limits[service][0] || global.length >= limits[service][1]) return false;
  windows.set(key, [...user, now]);
  windows.set(service, [...global, now]);
  return true;
}
