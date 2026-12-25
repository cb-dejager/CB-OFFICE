"use client";

import { useCallback, useState, type FormEvent } from "react";
import { adminToken, api, clearFallbackSessionToken } from "@/lib/api-client";

/**
 * Shared logout for the sidebar and the account page.
 *
 * Use it on `<form method="post" action="/api/auth/logout" onSubmit={logout}>`:
 * before hydration (slow phone, slow network) the browser submits the form
 * itself and the server redirects home, so the button is never dead.
 */
export function useLogout() {
  const [pending, setPending] = useState(false);

  const logout = useCallback(async (event?: FormEvent) => {
    event?.preventDefault();
    setPending(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // The document reset below still drops every in-memory credential.
    } finally {
      clearFallbackSessionToken();
      adminToken.clear();
      // A full document reset also forgets memory-only profile and session data.
      window.location.replace(window.location.origin);
    }
  }, []);

  return { logout, pending };
}
