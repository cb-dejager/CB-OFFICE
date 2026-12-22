import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/marketing-shell";
import { CookieNotice } from "@/components/layout/cookie-notice";
import { LanguageSwitcher } from "@/components/layout/language-switcher";

/** A focused sign-in surface, without the marketing website navigation. */
export function AuthShell({ children }: { children: ReactNode }) {
  return <div className="auth-app-shell">
    <header className="auth-app-header">
      <Link href="/start" aria-label="CollaBrains PostAI" className="inline-flex min-h-10 items-center">
        <BrandMark compact />
      </Link>
      <LanguageSwitcher className="guided-language" />
    </header>
    <div className="px-4 sm:px-6"><CookieNotice inline /></div>
    <main id="main">{children}</main>
  </div>;
}
