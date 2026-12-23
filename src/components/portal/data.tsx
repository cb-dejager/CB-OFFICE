"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, clearFallbackSessionToken } from "@/lib/api-client";
import { LOCALE_COOKIE } from "@/i18n/messages";
import type { PortalSnapshot } from "@/lib/portal/model";
import { Button, Notice, errorText } from "./ui";

type Portal = { data: PortalSnapshot; reload: () => Promise<void>; openBraini: () => void };
const PortalContext = createContext<Portal | null>(null);

export function usePortal(): Portal {
  const value = useContext(PortalContext);
  if (!value) throw new Error("usePortal outside PortalData");
  return value;
}

/** Single source of portal state: loading, failure, expired session and refresh after writes. */
export function PortalData({ children, openBraini }: { children: ReactNode; openBraini: () => void }) {
  const [data, setData] = useState<PortalSnapshot | null>(null);
  const [error, setError] = useState<unknown>(null);
  const router = useRouter();
  const pathname = usePathname();

  const reload = useCallback(async () => {
    try {
      setData(await api<PortalSnapshot>("/api/portal/snapshot"));
      setError(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        clearFallbackSessionToken();
        setData(null);
        document.cookie = `${LOCALE_COOKIE}=de; path=/; max-age=31536000; samesite=lax`;
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        router.refresh();
        return;
      }
      setError(cause);
    }
  }, [router]);

  // Fresh data on every navigation, so a status is never older than the page view.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void reload(); });
    return () => { active = false; };
  }, [pathname, reload]);

  const failure = error ? (
    <Notice tone="danger" role="alert">
      <p>{errorText(error)}</p>
      {data && <p>Die angezeigten Daten sind möglicherweise veraltet.</p>}
      <p style={{ marginTop: ".5rem" }}><Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button></p>
    </Notice>
  ) : null;

  if (!data) {
    return failure ?? (
      <div className="cbp-stack" role="status" aria-busy="true">
        <p>Ihre Daten werden geladen …</p>
        <div className="cbp-skeleton" /><div className="cbp-skeleton" />
      </div>
    );
  }
  return <PortalContext value={{ data, reload, openBraini }}><div className="cbp-stack">{failure}{children}</div></PortalContext>;
}
