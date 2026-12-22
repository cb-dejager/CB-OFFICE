import type { Metadata } from "next";
import { GuestOrderSuccess } from "@/components/guest-checkout/guest-order-wizard";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function GuestOrderSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const sessionId = typeof params.session_id === "string" && params.session_id.length <= 255 ? params.session_id : null;
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <main className="wrap py-8 sm:py-12">
        <GuestOrderSuccess sessionId={sessionId} isLoggedIn={Boolean(user)} />
      </main>
    </MarketingShell>
  );
}
