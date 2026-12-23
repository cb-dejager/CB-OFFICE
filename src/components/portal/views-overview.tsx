"use client";

import Image from "next/image";
import Link from "next/link";
import { CalendarDays, FolderOpen, Inbox, Send, type LucideIcon } from "lucide-react";
import { formatDay, formatDateTime, APPLICATION_TYPES, STATUS } from "@/lib/portal/model";
import { usePortal } from "./data";
import { ButtonLink, Card, Notice, PageHeader, StatusBadge } from "./ui";

export function Overview() {
  const { data, openBraini } = usePortal();
  const needsInfo = data.applications.filter((a) => a.status === "needs_info");
  const running = data.applications.filter((a) => a.status !== "completed" && a.status !== "withdrawn");
  const unread = data.messages.filter((m) => m.sender === "staff" && !m.readAt).length;
  const openDeadlines = data.deadlines.filter((d) => !d.completed);
  const overdue = openDeadlines.filter((d) => d.dueOn < data.today).length;
  const appointments = data.appointments.filter((a) => a.status !== "cancelled" && (a.confirmedFor?.slice(0, 10) ?? a.preferredDate) >= data.today);

  const entries: { href: string; icon: LucideIcon; title: string; text: string }[] = [
    { href: "/portal/vorgaenge", icon: FolderOpen, title: "Meine Vorgänge", text: `${data.cases.filter((c) => c.status === "open").length} offen` },
    { href: "/portal/anfragen", icon: Send, title: "Meine Anfragen", text: `${running.length} laufend oder im Entwurf` },
    { href: "/portal/postfach", icon: Inbox, title: "Postfach", text: unread ? `${unread} ungelesen` : "Keine neuen Nachrichten" },
    { href: "/portal/termine", icon: CalendarDays, title: "Termine und Fristen", text: `${openDeadlines.length} Fristen, ${appointments.length} Termine${overdue ? ` · ${overdue} überfällig` : ""}` },
  ];

  return (
    <>
      <PageHeader title={`Guten Tag, ${data.user.name}`} intro="Hier regeln Sie Ihre Anliegen mit CollaBrains." actions={<ButtonLink href="/portal/anfragen/neu">Neue Anfrage</ButtonLink>} />

      {needsInfo.length > 0 && (
        <Notice tone="warn">
          <strong>Wir brauchen noch etwas von Ihnen.</strong>
          <ul>{needsInfo.map((a) => <li key={a.id}><Link href={`/portal/anfragen/${a.id}`} style={{ color: "inherit" }}>{APPLICATION_TYPES[a.type].title} ergänzen</Link></li>)}</ul>
        </Notice>
      )}
      {overdue > 0 && <Notice tone="danger">Bei {overdue} eingetragenen Frist(en) ist das Datum vorbei. <Link href="/portal/termine" style={{ color: "inherit" }}>Bitte prüfen</Link></Notice>}

      <nav aria-label="Schnellzugriff" className="cbp-grid">
        {entries.map(({ href, icon: Icon, title, text }) => (
          <Link key={href} href={href} className="cbp-card cbp-entry">
            <span className="cbp-entry-icon"><Icon size={22} aria-hidden /></span>
            <span><strong>{title}</strong><br /><span className="cbp-muted cbp-small">{text}</span></span>
          </Link>
        ))}
        <button type="button" className="cbp-card cbp-entry" onClick={openBraini}>
          <span className="cbp-entry-icon"><Image src="/logo/collabrains-partner-api-icon-512.png" alt="" width={44} height={44} /></span>
          <span><strong>Braini fragen</strong><br /><span className="cbp-muted cbp-small">Stand, fehlende Angaben und nächste Schritte</span></span>
        </button>
      </nav>

      <Card title="Aktuelle Anfragen" id="recent">
        {data.applications.length === 0 ? <p className="cbp-muted">Sie haben noch keine Anfrage gestellt.</p> : (
          <ul className="cbp-list">
            {data.applications.slice(0, 4).map((a) => (
              <li key={a.id} className="cbp-row cbp-between">
                <div className="cbp-break"><Link href={`/portal/anfragen/${a.id}`}>{APPLICATION_TYPES[a.type].title}</Link><p className="cbp-muted cbp-small">Stand: {formatDateTime(a.updatedAt)} · {STATUS[a.status].meaning}</p></div>
                <StatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {openDeadlines.length > 0 && (
        <Card title="Nächste Fristen" id="next">
          <ul className="cbp-list">{openDeadlines.slice(0, 3).map((d) => <li key={d.id} className="cbp-row cbp-between"><span className="cbp-break">{d.title}</span><strong>{formatDay(d.dueOn)}</strong></li>)}</ul>
        </Card>
      )}
    </>
  );
}
