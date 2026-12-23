"use client";

import { useEffect, useState } from "react";
import { Activity, Mail, TrendingUp } from "lucide-react";
import { Badge, Card, Skeleton } from "@/components/ui";
import { useI18n } from "@/i18n/provider";

type ActivityRow = {
  id: string;
  action: string;
  detail: Record<string, unknown> | null;
  ip: string | null;
  userId: string | null;
  createdAt: string;
};
type EmailRow = {
  id: string;
  kind: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
  toEmail: string | null;
};
type Funnel = {
  total: number;
  confirmed: number;
  unsubscribed: number;
  bySource: Array<{ source: string; count: number }>;
};

export function ActivityLog() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [funnel, setFunnel] = useState<Funnel | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/activity", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setActivity(data.activity ?? []);
        setEmails(data.emails ?? []);
        setFunnel(data.funnel ?? null);
      })
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-accent-deep">
            <TrendingUp className="size-4" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-ink">{t("admin.funnelTitle")}</h2>
            <p className="text-sm text-mute">{t("admin.funnelHelp")}</p>
          </div>
        </div>
        {funnel && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label={t("admin.leadsTotal")} value={funnel.total} />
            <Stat label={t("admin.leadsConfirmed")} value={funnel.confirmed} />
            <Stat label={t("admin.leadsUnsubscribed")} value={funnel.unsubscribed} />
          </div>
        )}
        {funnel?.bySource?.length ? (
          <ul className="divide-y divide-line text-sm">
            {funnel.bySource.map((row) => (
              <li key={row.source} className="flex items-center justify-between py-2">
                <span className="text-mute">{row.source}</span>
                <span className="font-semibold text-ink">{row.count}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mute">{t("admin.noLeadsYet")}</p>
        )}
      </Card>

      <Card className="space-y-3 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-accent-deep">
            <Mail className="size-4" aria-hidden />
          </span>
          <h2 className="text-lg font-semibold text-ink">{t("admin.emailLogTitle")}</h2>
        </div>
        <p className="text-sm text-mute">{t("admin.emailLogHelp")}</p>
        {emails.length === 0 ? (
          <p className="text-sm text-mute">{t("admin.noEmailsYet")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-mute">
                  <th className="py-2 pr-3 font-semibold">{t("admin.colWhen")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("admin.colKind")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("admin.colTo")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("admin.colStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {emails.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap py-2 pr-3 text-mute">{new Date(row.createdAt).toLocaleString()}</td>
                    <td className="py-2 pr-3">{row.kind}</td>
                    <td className="py-2 pr-3">{row.toEmail ?? "—"}</td>
                    <td className="py-2 pr-3">
                      <Badge tone={row.status === "sent" ? "accent" : "neutral"}>{row.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="space-y-3 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-accent-deep">
            <Activity className="size-4" aria-hidden />
          </span>
          <h2 className="text-lg font-semibold text-ink">{t("admin.activityTitle")}</h2>
        </div>
        {activity.length === 0 ? (
          <p className="text-sm text-mute">{t("admin.noActivityYet")}</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {activity.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-semibold text-ink">{row.action}</span>
                <span className="text-mute">{row.ip ? `${row.ip} · ` : ""}{new Date(row.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <p className="text-2xl font-bold tabular-nums text-ink">{value}</p>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-mute">{label}</p>
    </div>
  );
}
