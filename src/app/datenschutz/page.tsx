import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { DatenschutzClient } from "@/components/legal/datenschutz-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Datenschutz | CollaBrains PostAI" };

export default async function DatenschutzPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><DatenschutzClient /></MarketingShell>;
}
