import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { BarrierefreiheitClient } from "@/components/legal/barrierefreiheit-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Barrierefreiheit | CollaBrains PostAI" };

export default async function BarrierefreiheitPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><BarrierefreiheitClient /></MarketingShell>;
}
