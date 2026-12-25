import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { ImpressumClient } from "@/components/legal/impressum-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Impressum | CollaBrains PostAI" };

export default async function ImpressumPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><ImpressumClient /></MarketingShell>;
}
