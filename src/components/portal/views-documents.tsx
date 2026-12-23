"use client";

import { FileText } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { api, apiFile } from "@/lib/api-client";
import { MAX_DOCUMENT_BYTES, formatDateTime, type DocumentDto } from "@/lib/portal/model";
import { usePortal } from "./data";
import { Badge, Button, ButtonLink, Card, EmptyState, Field, Notice, PageHeader, errorText } from "./ui";

export function UploadForm({ caseId, applicationId }: { caseId: string; applicationId?: string }) {
  const { reload } = usePortal();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const id = applicationId ? "dokument" : `upload-${caseId}`;

  async function upload(event: FormEvent) {
    event.preventDefault();
    setDone("");
    const file = input.current?.files?.[0];
    if (!file) return setError("Bitte wählen Sie zuerst eine Datei aus.");
    if (file.size > MAX_DOCUMENT_BYTES) return setError("Die Datei ist größer als 8 MB.");
    setError("");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("caseId", caseId);
      if (applicationId) form.set("applicationId", applicationId);
      await api("/api/portal/documents", { method: "POST", body: form });
      setDone(`„${file.name}“ wurde gespeichert, aber noch nicht gesendet.`);
      if (input.current) input.current.value = "";
      await reload();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  return (
    <form className="cbp-stack-s" onSubmit={upload} noValidate>
      <Field id={id} label="Dokument hinzufügen" hint="PDF, JPG oder PNG, höchstens 8 MB" error={error}>{(p) => <input {...p} ref={input} type="file" accept="application/pdf,image/png,image/jpeg" />}</Field>
      {error && <span role="alert" className="cbp-sr">{error}</span>}
      {done && <Notice tone="ok" role="status">{done}</Notice>}
      <div><Button type="submit" variant="secondary" busy={busy}>Hochladen</Button></div>
    </form>
  );
}

export function DocumentList({ documents }: { documents: DocumentDto[] }) {
  const { reload } = usePortal();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState("");

  async function download(document_: DocumentDto) {
    setError("");
    try {
      const { blob } = await apiFile(`/api/portal/documents/${document_.id}`);
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: document_.filename });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(errorText(cause)); }
  }

  async function remove(id: string) {
    setError("");
    try {
      await api(`/api/portal/documents/${id}`, { method: "DELETE" });
      setConfirming("");
      await reload();
    } catch (cause) { setError(errorText(cause)); }
  }

  if (!documents.length) return <p className="cbp-muted">Noch keine Dokumente.</p>;
  return (
    <>
      {error && <Notice tone="danger" role="alert">{error}</Notice>}
      <ul className="cbp-list">
        {documents.map((d) => (
          <li key={d.id} className="cbp-row cbp-between">
            <div className="cbp-break">
              <strong>{d.filename}</strong>
              <p className="cbp-muted cbp-small">{formatDateTime(d.createdAt)} · {Math.max(1, Math.round(d.size / 1024))} KB</p>
              <Badge tone={d.locked ? "ok" : "neutral"}>{d.locked ? "Mit Anfrage gesendet" : "Nicht gesendet"}</Badge>
            </div>
            <div className="cbp-row">
              <Button variant="secondary" aria-label={`${d.filename} herunterladen`} onClick={() => void download(d)}>Herunterladen</Button>
              {!d.locked && (confirming === d.id
                ? <><Button variant="danger" onClick={() => void remove(d.id)}>Endgültig löschen</Button><Button variant="secondary" onClick={() => setConfirming("")}>Abbrechen</Button></>
                : <Button variant="danger" aria-label={`${d.filename} löschen`} onClick={() => setConfirming(d.id)}>Löschen</Button>)}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Documents() {
  const { data } = usePortal();
  const [caseId, setCaseId] = useState("");
  const selected = caseId || data.cases.find((c) => c.status === "open")?.id;
  return (
    <>
      <PageHeader title="Dokumente" intro="Ihre Unterlagen werden verschlüsselt gespeichert. CollaBrains sieht sie erst, wenn Sie sie mit einer Anfrage senden." />
      {!selected ? (
        <EmptyState icon={FileText} title="Noch keine Dokumente" text="Legen Sie zuerst einen Vorgang an oder beginnen Sie eine Anfrage." action={<ButtonLink href="/portal/anfragen/neu">Neue Anfrage</ButtonLink>} />
      ) : (
        <>
          <Card title="Hochladen" id="upload">
            <Field id="upload-case" label="Zu welchem Vorgang?">{(p) => (
              <select {...p} value={selected} onChange={(e) => setCaseId(e.target.value)}>
                {data.cases.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.reference})</option>)}
              </select>
            )}</Field>
            <UploadForm key={selected} caseId={selected} />
          </Card>
          <Card title="Gespeicherte Dokumente" id="all-documents"><DocumentList documents={data.documents} /></Card>
        </>
      )}
    </>
  );
}
