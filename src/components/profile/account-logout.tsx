"use client";

import { LogOut } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { api, clearFallbackSessionToken } from "@/lib/api-client";

export function AccountLogout() {
  const { t } = useI18n();

  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      clearFallbackSessionToken();
      window.location.replace(window.location.origin);
    }
  }

  return (
    <button type="button" onClick={logout} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-bold text-ink transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800">
      <LogOut size={16} aria-hidden />{t("common.logout")}
    </button>
  );
}
