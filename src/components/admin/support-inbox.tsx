"use client";

import { useEffect, useState } from "react";
import { Inbox, Mail, RefreshCw, Search } from "lucide-react";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui";
import { api } from "@/lib/api-client";

interface InboxItem {
  id: string;
  kind: "support" | "widerruf";
  reference: string;
  email: string;
  name: string | null;
  topic: string | null;
  orderRef: string | null;
  address: string | null;
  message: string;
  locale: string;
  createdAt: string;
}

export function SupportInbox() {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "support" | "widerruf">("all");
  const [query, setQuery] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    api<{ items: InboxItem[] }>("/api/admin/support")
      .then((res) => {
        if (active) {
          setItems(res.items ?? []);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Kon inbox niet laden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick]);

  const needle = query.trim().toLowerCase();
  const visible = items.filter((item) => {
    if (filter !== "all" && item.kind !== filter) return false;
    if (!needle) return true;
    return `${item.reference} ${item.email} ${item.orderRef ?? ""} ${item.topic ?? ""} ${item.message}`
      .toLowerCase()
      .includes(needle);
  });

  return (
    <Card className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Support &amp; Widerruf Inbox</h2>
          <p className="text-xs text-mute">
            Inkomende berichten via <code>/support</code> en digitale herroepingen via <code>/widerrufsrecht</code>.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setLoading(true);
            setError(null);
            setTick((n) => n + 1);
          }}
          icon={<RefreshCw className="size-3.5" aria-hidden />}
        >
          Vernieuwen
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
          {(["all", "support", "widerruf"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-3 py-1.5 transition ${
                filter === key ? "bg-graphite text-white" : "text-mute hover:text-ink"
              }`}
            >
              {key === "all" ? `Alles (${items.length})` : key === "support" ? "Support" : "Widerruf"}
            </button>
          ))}
        </div>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Zoek referentie, e-mail of tekst…"
            className="h-9 w-full rounded-full border border-line-strong bg-white pl-9 pr-3 text-xs text-ink outline-none focus:border-accent"
          />
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : error ? (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Geen berichten"
          description="Nieuwe vragen via /support en herroepingen via /widerrufsrecht verschijnen hier automatisch."
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((item) => (
            <li key={item.id} className="space-y-2 rounded-2xl border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.kind === "widerruf" ? "warning" : "neutral"}>
                    {item.kind === "widerruf" ? "Widerruf" : item.topic ?? "Support"}
                  </Badge>
                  <span className="font-mono text-xs font-bold text-ink">{item.reference}</span>
                  {item.orderRef && <span className="text-xs text-mute">Order: {item.orderRef}</span>}
                </div>
                <span className="text-[11px] text-faint">
                  {new Date(item.createdAt).toLocaleString("de-DE")}
                </span>
              </div>
              <p className="text-xs font-semibold text-ink-2">
                {item.name ? `${item.name} · ` : ""}{item.email}
                {item.address ? ` · ${item.address}` : ""}
              </p>
              {item.message && <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{item.message}</p>}
              {item.email && (
                <div className="flex justify-end pt-1">
                  <a
                    href={`mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent(`Re: ${item.reference}`)}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    <Mail className="size-3.5 text-accent" aria-hidden />
                    Antwoorden via e-mail
                  </a>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
