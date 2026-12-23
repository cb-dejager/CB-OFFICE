import type { Metadata } from "next";
import { GuestOrderWizard } from "@/components/guest-checkout/guest-order-wizard";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function GuestOrderPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <div className="wrap py-8 sm:py-12">
        <GuestOrderWizard isLoggedIn={Boolean(user)} paymentStopped={params.payment === "cancelled"} />
      </div>
    </MarketingShell>
  );
}
