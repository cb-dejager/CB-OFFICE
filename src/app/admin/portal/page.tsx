import { notFound } from "next/navigation";
import "@fontsource-variable/inter";
import "../../portal/portal.css";
import { StaffQueue } from "@/components/portal/staff-queue";
import { portalEnabled } from "@/lib/portal/flag";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bearbeitung – CollaBrains", robots: { index: false, follow: false } };

export default function Page() {
  if (!portalEnabled()) notFound();
  return <StaffQueue />;
}
