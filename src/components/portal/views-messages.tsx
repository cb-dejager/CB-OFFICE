"use client";

import { useSearchParams } from "next/navigation";
import { Inbox } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/portal/model";
import { usePortal } from "./data";
import { Badge, Button, Card, EmptyState, ErrorSummary, Field, Notice, PageHeader, errorText } from "./ui";

export function Messages() {
  const { data, reload } = usePortal();
  const params = useSearchParams();
  const preselected = data.cases.some((c) => c.id === params.get("vorgang")) ? params.get("vorgang")! : "";
  const [writing, setWriting] = useState(Boolean(preselected));
  const [form, setForm] = useState({ caseId: preselected, subject: "", body: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.subject.trim().length < 3) next.subject = "Bitte geben Sie einen Betreff ein.";
    if (form.body.trim().length < 5) next.body = "Bitte schreiben Sie Ihre Nachricht.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setFailure("");
    try {
      await api("/api/portal/messages", { method: "POST", json: { ...form, caseId: form.caseId || null } });
      setForm({ caseId: "", subject: "", body: "" });
      setWriting(false);
      setSent(true);
      await reload();
    } catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }

  async function markRead(id: string) {
    try { await api("/api/portal/messages/read", { method: "POST", json: { ids: [id] } }); await reload(); }
    catch (error) { setFailure(errorText(error)); }
  }

  return (
    <>
      <PageHeader title="Postfach" intro="Nachrichten zwischen Ihnen und CollaBrains. Es werden keine E-Mail-Benachrichtigungen versendet." actions={<Button aria-expanded={writing} onClick={() => { setWriting(!writing); setSent(false); }}>Nachricht schreiben</Button>} />
      {sent && <Notice tone="ok" role="status">Ihre Nachricht wurde an CollaBrains gesendet. Eine feste Antwortzeit gibt es nicht.</Notice>}
      {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
      {writing && (
        <form className="cbp-card cbp-stack-s" onSubmit={send} noValidate>
          <ErrorSummary errors={errors} />
          <Field id="message-case" label="Vorgang" required={false}>{(p) => (
            <select {...p} value={form.caseId} onChange={(e) => setForm({ ...form, caseId: e.target.value })}>
              <option value="">Ohne Vorgang</option>
              {data.cases.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.reference})</option>)}
            </select>
          )}</Field>
          <Field id="subject" label="Betreff" error={errors.subject} required>{(p) => <input {...p} value={form.subject} maxLength={160} onChange={(e) => setForm({ ...form, subject: e.target.value })} />}</Field>
          <Field id="body" label="Nachricht" error={errors.body} required>{(p) => <textarea {...p} value={form.body} maxLength={5000} onChange={(e) => setForm({ ...form, body: e.target.value })} />}</Field>
          <div><Button type="submit" busy={busy}>Senden</Button></div>
        </form>
      )}
      {data.messages.length === 0 ? (
        <EmptyState icon={Inbox} title="Ihr Postfach ist leer" text="Wenn Sie uns schreiben oder wir Ihnen antworten, erscheint die Nachricht hier." />
      ) : (
        <Card>
          <ul className="cbp-list">
            {data.messages.map((m) => (
              <li key={m.id} className="cbp-stack-s">
                <div className="cbp-row cbp-between">
                  <h2 className="cbp-break">{m.subject}</h2>
                  {m.sender === "staff" && !m.readAt && <Badge tone="info">Ungelesen</Badge>}
                </div>
                <p className="cbp-muted cbp-small">{m.sender === "staff" ? "Von CollaBrains" : "Von Ihnen"} · {formatDateTime(m.createdAt)}{m.caseId && ` · ${data.cases.find((c) => c.id === m.caseId)?.reference ?? ""}`}</p>
                <p className="cbp-pre">{m.body}</p>
                {m.sender === "staff" && !m.readAt && <div><Button variant="secondary" onClick={() => void markRead(m.id)}>Als gelesen markieren</Button></div>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
