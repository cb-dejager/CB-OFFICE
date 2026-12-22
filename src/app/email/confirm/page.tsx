import type { Metadata } from "next";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { EmailActionPanel } from "@/components/marketing/email-action-panel";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function EmailConfirmPage({ searchParams }: { searchParams: SearchParams }) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = typeof raw === "string" ? raw.slice(0, 140) : "";
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <main className="wrap flex min-h-[55vh] items-center justify-center py-12 sm:py-16">
        <EmailActionPanel key={`confirm:${token}`} action="confirm" token={token} />
      </main>
    </MarketingShell>
  );
}
