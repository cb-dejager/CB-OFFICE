"use client";

import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { APPLICATION_TYPES, formatDateTime } from "@/lib/portal/model";
import { usePortal } from "./data";
import { Badge, Button, ButtonLink, Card, EmptyState, ErrorSummary, Field, Notice, PageHeader, StatusBadge, errorText } from "./ui";
import { DocumentList, UploadForm } from "./views-documents";

export function Cases() {
  const { data, reload } = usePortal();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function create(event: FormEvent) {
    event.preventDefault();
    setFailure("");
    if (title.trim().length < 3) return setErrors({ "case-title": "Bitte geben Sie eine Bezeichnung mit mindestens 3 Zeichen ein." });
    setErrors({});
    setBusy(true);
    try {
      await api("/api/portal/cases", { method: "POST", json: { title } });
      setTitle("");
      setAdding(false);
      await reload();
    } catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Meine Vorgänge" intro="Ein Vorgang bündelt Anfragen, Unterlagen und Nachrichten zu einem Thema." actions={<Button variant="secondary" aria-expanded={adding} onClick={() => setAdding(!adding)}>Vorgang anlegen</Button>} />
      {adding && (
        <form className="cbp-card cbp-stack-s" onSubmit={create} noValidate>
          <ErrorSummary errors={errors} />
          {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
          <Field id="case-title" label="Bezeichnung" error={errors["case-title"]} required>{(p) => <input {...p} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <div><Button type="submit" busy={busy}>Speichern</Button></div>
        </form>
      )}
      {data.cases.length === 0 ? (
        <EmptyState icon={FolderOpen} title="Noch keine Vorgänge" text="Mit Ihrer ersten Anfrage wird automatisch ein Vorgang angelegt." action={<ButtonLink href="/portal/anfragen/neu">Neue Anfrage</ButtonLink>} />
      ) : (
        <Card>
          <ul className="cbp-list">
            {data.cases.map((c) => (
              <li key={c.id} className="cbp-row cbp-between">
                <div className="cbp-break"><Link href={`/portal/vorgaenge/${c.id}`}><strong>{c.title}</strong></Link><p className="cbp-muted cbp-small">{c.reference} · zuletzt geändert {formatDateTime(c.updatedAt)}</p></div>
                <Badge tone={c.status === "open" ? "info" : "neutral"}>{c.status === "open" ? "Offen" : "Abgelegt"}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function CaseDetail({ id }: { id: string }) {
  const { data, reload } = usePortal();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const item = data.cases.find((c) => c.id === id);
  if (!item) return <EmptyState icon={FolderOpen} title="Vorgang nicht gefunden" text="Er existiert nicht oder gehört nicht zu Ihrem Konto." action={<ButtonLink href="/portal/vorgaenge">Zur Übersicht</ButtonLink>} />;
  const applications = data.applications.filter((a) => a.caseId === id);
  const messages = data.messages.filter((m) => m.caseId === id);

  async function toggle() {
    setBusy(true);
    setFailure("");
    try {
      await api(`/api/portal/cases/${id}`, { method: "PATCH", json: { status: item!.status === "open" ? "closed" : "open" } });
      await reload();
    } catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={item.title} intro={`${item.reference} · ${item.status === "open" ? "Offen" : "Abgelegt"}`} actions={<Button variant="secondary" busy={busy} onClick={() => void toggle()}>{item.status === "open" ? "Vorgang ablegen" : "Wieder öffnen"}</Button>} />
      {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
      <Card title="Anfragen" id="case-applications">
        {applications.length === 0 ? <p className="cbp-muted">In diesem Vorgang gibt es noch keine Anfrage.</p> : (
          <ul className="cbp-list">{applications.map((a) => <li key={a.id} className="cbp-row cbp-between"><Link href={`/portal/anfragen/${a.id}`}>{APPLICATION_TYPES[a.type].title}</Link><StatusBadge status={a.status} /></li>)}</ul>
        )}
        <div><ButtonLink variant="secondary" href={`/portal/anfragen/neu?vorgang=${id}`}>Anfrage in diesem Vorgang</ButtonLink></div>
      </Card>
      <Card title="Unterlagen" id="case-documents">
        <DocumentList documents={data.documents.filter((d) => d.caseId === id)} />
        <UploadForm caseId={id} />
      </Card>
      <Card title="Nachrichten" id="case-messages">
        {messages.length === 0 ? <p className="cbp-muted">Keine Nachrichten zu diesem Vorgang.</p> : (
          <ul className="cbp-list">{messages.map((m) => <li key={m.id}><strong>{m.subject}</strong><p className="cbp-muted cbp-small">{m.sender === "staff" ? "Von CollaBrains" : "Von Ihnen"} · {formatDateTime(m.createdAt)}</p></li>)}</ul>
        )}
        <div><ButtonLink variant="secondary" href={`/portal/postfach?vorgang=${id}`}>Nachricht schreiben</ButtonLink></div>
      </Card>
    </>
  );
}
