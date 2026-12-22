import type { Metadata } from "next";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { EmailActionPanel } from "@/components/marketing/email-action-panel";
import { getCurrentUser } from "@/lib/auth/session";
import type { MarketingTopic } from "@/lib/communication-email";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

type SearchParams = Promise<{ token?: string | string[]; topic?: string | string[] }>;

export default async function EmailUnsubscribePage({ searchParams }: { searchParams: SearchParams }) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const tokenValue = Array.isArray(params.token) ? params.token[0] : params.token;
  const topicValue = Array.isArray(params.topic) ? params.topic[0] : params.topic;
  const token = typeof tokenValue === "string" ? tokenValue.slice(0, 140) : "";
  const topic: MarketingTopic | null = topicValue === "tips" || topicValue === "campaign" ? topicValue : null;
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <main className="wrap flex min-h-[55vh] items-center justify-center py-12 sm:py-16">
        <EmailActionPanel key={`unsubscribe:${topic ?? "invalid"}:${token}`} action="unsubscribe" token={token} topic={topic} />
      </main>
    </MarketingShell>
  );
}
