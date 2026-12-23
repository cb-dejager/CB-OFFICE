import type { Metadata } from "next";
import { GuestOrderWizard } from "@/components/guest-checkout/guest-order-wizard";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function GuestOrderPage() {
  const user = await getCurrentUser();
  return <GuestOrderWizard isLoggedIn={Boolean(user)} immersive />;
}
