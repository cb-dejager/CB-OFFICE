import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { WiderrufClient } from "@/components/legal/widerruf-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Widerrufsrecht | CollaBrains PostAI" };

export default async function WiderrufsrechtPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><WiderrufClient /></MarketingShell>;
}
