/** Release switch. Off in production unless PORTAL_ENABLED=1; PORTAL_ENABLED=0 always turns it off. */
export function portalEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.PORTAL_ENABLED === "1") return true;
  if (env.PORTAL_ENABLED === "0") return false;
  return env.NODE_ENV !== "production";
}
