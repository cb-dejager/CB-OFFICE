import { getCurrentUser } from "@/lib/auth/session";
import { GuidedStart } from "@/components/guided/guided-start";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  const user = await getCurrentUser();
  return <GuidedStart initialUserId={user?.id ?? null} initialUserEmail={user?.email ?? null} />;
}
