"use client";

/** Staff workflow. Protected by the existing admin session; all data comes from /api/admin/portal. */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, apiFile, ApiError } from "@/lib/api-client";
import { APPLICATION_TYPES, NOTE_REQUIRED, STATUS, formatDateTime, formatDay, staffTargets, type ApplicationDto, type AppointmentDto, type DocumentDto, type EventDto, type MessageDto, type PortalApplicationStatus } from "@/lib/portal/model";
import { Button, Card, Field, Notice, PageHeader, StatusBadge, errorText } from "./ui";

type Person = { userName: string; userEmail: string };
type Queue = {
  applications: (ApplicationDto & Person & { reference: string; userId: string })[];
  events: EventDto[];
  documents: DocumentDto[];
  messages: (Person & { message: MessageDto & { userId: string } })[];
  appointments: (Person & { appointment: AppointmentDto })[];
};

const ACTION: Partial<Record<PortalApplicationStatus, string>> = { in_review: "Bearbeitung beginnen", needs_info: "Rückfrage senden", completed: "Bearbeitung abschließen" };

/** A thread needs an answer when the customer wrote last. */
function unanswered(messages: Queue["messages"]) {
  const latest = new Map<string, Queue["messages"][number]>();
  for (const entry of messages) {
    const key = `${entry.message.userId}|${entry.message.caseId}|${entry.message.subject.replace(/^Re: /, "")}`;
    if (!latest.has(key)) latest.set(key, entry);
  }
  return [...latest.values()].filter((entry) => entry.message.sender === "user");
}

export function StaffQueue() {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [locked, setLocked] = useState(false);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try { setQueue(await api<Queue>("/api/admin/portal")); setLocked(false); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) { setLocked(true); setQueue(null); }
      else setFailure(errorText(error));
    }
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  async function post(json: Record<string, unknown>, key: string) {
    setBusy(true);
    setFailure("");
    try {
      await api("/api/admin/portal", { method: "POST", json });
      // Clear only what was actually sent; text typed while the request ran stays.
      const sent = json.note ?? json.body ?? "";
      setNotes((n) => ((n[key] ?? "") === sent ? { ...n, [key]: "" } : n));
    } catch (error) { setFailure(errorText(error)); }
    await load();
    setBusy(false);
  }

  async function download(document_: DocumentDto) {
    try {
      const { blob } = await apiFile(`/api/admin/portal/documents/${document_.id}`);
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: document_.filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setFailure(errorText(error)); }
  }

  const note = (key: string) => notes[key] ?? "";
  const open = queue?.applications.filter((a) => staffTargets(a.status).length) ?? [];
  const threads = queue ? unanswered(queue.messages) : [];

  return (
    <div className="cbp" lang="de">
      <main className="cbp-main cbp-stack">
        <PageHeader title="Bearbeitung" intro="Eingegangene Anfragen, unbeantwortete Nachrichten und Terminwünsche." actions={<Link href="/admin">Zur Verwaltung</Link>} />
        {locked && <Notice tone="warn">Bitte entsperren Sie zuerst die <Link href="/admin">Verwaltung</Link> und öffnen Sie diese Seite erneut.</Notice>}
        {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
        {queue && (
          <>
            <Card title={`Offene Anfragen (${open.length})`} id="queue">
              {!open.length && <p className="cbp-muted">Keine offenen Anfragen.</p>}
              <ul className="cbp-list">
                {open.map((a) => (
                  <li key={a.id} className="cbp-stack-s">
                    <div className="cbp-row cbp-between"><h3>{APPLICATION_TYPES[a.type].title} · {a.reference}</h3><StatusBadge status={a.status} /></div>
                    <p className="cbp-muted cbp-small cbp-break">{a.userName} · {a.userEmail} · gesendet {a.submittedAt && formatDateTime(a.submittedAt)}</p>
                    <dl className="cbp-terms">
                      {APPLICATION_TYPES[a.type].fields.filter((f) => a.data[f.name]).map((f) => <div key={f.name}><dt>{f.label}</dt><dd>{f.kind === "date" ? formatDay(a.data[f.name]) : a.data[f.name]}</dd></div>)}
                    </dl>
                    <div className="cbp-row">{queue.documents.filter((d) => d.applicationId === a.id && d.locked).map((d) => <Button key={d.id} variant="secondary" onClick={() => void download(d)}>{d.filename}</Button>)}</div>
                    <Field id={`note-${a.id}`} label="Nachricht zum Statuswechsel (für die Kundin / den Kunden sichtbar)">{(p) => <textarea {...p} value={note(a.id)} maxLength={2000} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />}</Field>
                    <div className="cbp-row">
                      {staffTargets(a.status).map((to) => (
                        <Button key={to} busy={busy} disabled={NOTE_REQUIRED.includes(to) && !note(a.id).trim()} variant={to === "in_review" ? "primary" : "secondary"} onClick={() => void post({ action: "transition", applicationId: a.id, to, note: note(a.id) }, a.id)}>{ACTION[to] ?? STATUS[to].label}</Button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card title={`Unbeantwortete Nachrichten (${threads.length})`} id="threads">
              {!threads.length && <p className="cbp-muted">Alles beantwortet.</p>}
              <ul className="cbp-list">
                {threads.map(({ message: m, userName, userEmail }) => (
                  <li key={m.id} className="cbp-stack-s">
                    <h3 className="cbp-break">{m.subject}</h3>
                    <p className="cbp-muted cbp-small cbp-break">{userName} · {userEmail} · {formatDateTime(m.createdAt)}</p>
                    <p className="cbp-pre">{m.body}</p>
                    <Field id={`reply-${m.id}`} label="Antwort">{(p) => <textarea {...p} value={note(m.id)} maxLength={5000} onChange={(e) => setNotes({ ...notes, [m.id]: e.target.value })} />}</Field>
                    <div><Button busy={busy} disabled={note(m.id).trim().length < 2} onClick={() => void post({ action: "reply", messageId: m.id, body: note(m.id) }, m.id)}>Antwort senden</Button></div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card title={`Terminwünsche (${queue.appointments.length})`} id="requests">
              {!queue.appointments.length && <p className="cbp-muted">Keine offenen Terminwünsche.</p>}
              <ul className="cbp-list">
                {queue.appointments.map(({ appointment: a, userName, userEmail }) => (
                  <li key={a.id} className="cbp-stack-s">
                    <h3 className="cbp-break">{a.topic}</h3>
                    <p className="cbp-muted cbp-small cbp-break">{userName} · {userEmail} · Wunsch: {formatDay(a.preferredDate)}, {a.slot}, {a.channel}</p>
                    <Field id={`when-${a.id}`} label="Bestätigter Zeitpunkt (Ihre Ortszeit)">{(p) => <input {...p} type="datetime-local" value={note(a.id)} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />}</Field>
                    <div><Button busy={busy} disabled={!note(a.id)} onClick={() => void post({ action: "confirm_appointment", appointmentId: a.id, confirmedFor: new Date(note(a.id)).toISOString() }, a.id)}>Termin bestätigen</Button></div>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
