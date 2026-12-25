import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { getCurrentUser } from "@/lib/auth/session";
import { getAuthentikConfig } from "@/lib/auth/authentik";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthentikFlowForm } from "@/components/auth/authentik-flow-form";

export const dynamic = "force-dynamic";

/** Only allow same-origin relative redirects after login. */
function safeNext(value: string | undefined): string {
  const fallback = "/mijn-post";
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "https://postai.invalid");
    if (url.origin !== "https://postai.invalid" || url.pathname.startsWith("//") || url.pathname === "/login" || url.pathname.startsWith("/api/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const needsAdmin = next === "/admin" || next.startsWith("/admin/") || next.startsWith("/admin?");

  const user = await getCurrentUser();
  if (user && (!needsAdmin || (await isAdminAuthenticated()))) redirect(next);

  const authentik = getAuthentikConfig();
  const initialMode = params.mode === "register" ? "register" : "login";

  return (
    <AuthShell>
      {authentik ? (
        <AuthentikFlowForm
          key={`${initialMode}:${next}:ak`}
          initialMode={initialMode}
          next={next}
          enrollmentEnabled={Boolean(authentik.enrollmentFlowSlug)}
        />
      ) : (
        <AuthForm key={`${initialMode}:${next}`} initialMode={initialMode} next={next} />
      )}
    </AuthShell>
  );
}
