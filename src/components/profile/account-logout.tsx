"use client";

import { LogOut } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useLogout } from "@/hooks/use-logout";

export function AccountLogout() {
  const { t } = useI18n();
  const { logout, pending } = useLogout();

  return (
    <form method="post" action="/api/auth/logout" onSubmit={logout}>
      <button type="submit" disabled={pending} aria-busy={pending} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-bold text-ink transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-60">
        <LogOut size={16} aria-hidden />{t("common.logout")}
      </button>
    </form>
  );
}
