import { MailScanner } from "@/components/mail/scanner";

export const dynamic = "force-dynamic";
export const metadata = { title: "Poststation – CollaBrains", robots: { index: false, follow: false } };

/** Scan station. All data comes from /v1, which checks the admin session itself. */
export default function Page() {
  return <MailScanner />;
}
