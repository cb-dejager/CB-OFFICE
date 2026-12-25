import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { AgbClient } from "@/components/legal/agb-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "AGB | CollaBrains PostAI" };

export default async function AgbPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><AgbClient /></MarketingShell>;
}
