import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { isAdminAuthenticated, isAdminConfigured } from "@/lib/auth/admin";
import { getAuthentikConfig } from "@/lib/auth/authentik";

export const dynamic = "force-dynamic";

/** Only the presence of a verified cookie is rendered. All order data is independently protected. */
export default async function AdminPage() {
  const authentik = getAuthentikConfig();
  return (
    <AdminDashboard
      hasSession={await isAdminAuthenticated()}
      authentikEnabled={Boolean(authentik && authentik.adminGroup)}
      passwordEnabled={isAdminConfigured()}
    />
  );
}
