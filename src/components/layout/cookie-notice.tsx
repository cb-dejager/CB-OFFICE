"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useI18n } from "@/i18n/provider";
import { Button } from "@/components/ui";

const STORAGE_KEY = "postai.cookieAck";

// Tiny external store around the acknowledgement flag: same-tab updates are
// pushed through the listener set (the native `storage` event only fires in
// other tabs), which keeps the component free of setState-in-effect.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getAckedSnapshot(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Storage unavailable (private mode): don't nag on every page view.
    return true;
  }
}

/**
 * One shared cookie notice (design language of the rest of the site) for every
 * page. Only a local acknowledgement is stored — the site itself runs without
 * tracking cookies, and the legal text lives at /juridisch#cookies.
 */
export function CookieNotice({ inline = false }: { inline?: boolean } = {}) {
  const { t } = useI18n();
  const acked = useSyncExternalStore(subscribe, getAckedSnapshot, () => true);

  function accept() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore — the banner simply shows again next visit.
    }
    for (const listener of listeners) listener();
  }

  if (acked) return null;

  return (
    <aside
      role="region"
      aria-label={t("cookie.title")}
      className={inline
        ? "mx-auto mt-3 w-full max-w-xl rounded-2xl border border-line bg-white/95 p-4 shadow-[0_18px_60px_-30px_rgba(21,31,61,0.28)] backdrop-blur sm:p-5"
        : "fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-2xl border border-line bg-white/95 p-4 shadow-[0_18px_60px_-30px_rgba(21,31,61,0.55)] backdrop-blur sm:inset-x-6 sm:p-5"}
    >
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-mute">
        {t("cookie.title")}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
        {t("cookie.text")}{" "}
        <Link href="/juridisch#cookies" className="font-semibold text-accent underline underline-offset-2">
          {t("cookie.link")}
        </Link>
      </p>
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="accent" onClick={accept}>
          {t("cookie.accept")}
        </Button>
      </div>
    </aside>
  );
}
