import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import "@fontsource-variable/inter";
import "./portal.css";
import { PortalShell } from "@/components/portal/shell";
import { portalEnabled } from "@/lib/portal/flag";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "Mein CollaBrains", template: "%s – Mein CollaBrains" },
  description: "Persönlicher Bereich von CollaBrains, einem unabhängigen privaten Dienstleister.",
  robots: { index: false, follow: false },
};

/** No personal data is rendered on the server; every record is fetched through authorised APIs. */
export default function PortalLayout({ children }: { children: ReactNode }) {
  if (!portalEnabled()) notFound();
  return <PortalShell>{children}</PortalShell>;
}
