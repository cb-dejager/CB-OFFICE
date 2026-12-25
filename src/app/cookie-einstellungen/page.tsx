import { getCurrentUser } from "@/lib/auth/session";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { CookiePageClient } from "@/components/legal/cookie-page-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cookie-Einstellungen | CollaBrains PostAI" };

export default async function CookieEinstellungenPage() {
  const user = await getCurrentUser();
  return <MarketingShell isLoggedIn={Boolean(user)}><CookiePageClient /></MarketingShell>;
}
