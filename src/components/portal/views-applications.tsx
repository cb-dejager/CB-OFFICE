"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import {
  APPLICATION_TYPES, DISCLAIMER, STATUS, canTransition, cleanData, fieldErrors, formatDateTime, formatDay, isEditable, missingItems,
  type ApplicationDto, type PortalApplicationType, type PortalField,
} from "@/lib/portal/model";
import { usePortal } from "./data";
import { Button, ButtonLink, Card, EmptyState, ErrorSummary, Field, Notice, PageHeader, StatusBadge, errorText } from "./ui";
import { DocumentList, UploadForm } from "./views-documents";

export function Applications() {
  const { data } = usePortal();
  return (
    <>
      <PageHeader title="Meine Anfragen" intro="Status und Verlauf Ihrer Anfragen an CollaBrains." actions={<ButtonLink href="/portal/anfragen/neu">Neue Anfrage</ButtonLink>} />
      {data.applications.length === 0 ? (
        <EmptyState icon={Send} title="Noch keine Anfragen" text="Beginnen Sie eine Anfrage. Sie können sie jederzeit als Entwurf speichern." action={<ButtonLink href="/portal/anfragen/neu">Erste Anfrage beginnen</ButtonLink>} />
      ) : (
        <Card>
          <ul className="cbp-list">
            {data.applications.map((a) => (
              <li key={a.id} className="cbp-row cbp-between">
                <div className="cbp-break">
                  <Link href={`/portal/anfragen/${a.id}`}><strong>{APPLICATION_TYPES[a.type].title}</strong></Link>
                  <p className="cbp-muted cbp-small">{data.cases.find((c) => c.id === a.caseId)?.reference} · {a.submittedAt ? `gesendet ${formatDateTime(a.submittedAt)}` : "noch nicht gesendet"}</p>
                </div>
                <StatusBadge status={a.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function NewApplication() {
  const { data, reload } = usePortal();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("type");
  const [type, setType] = useState(requested && Object.hasOwn(APPLICATION_TYPES, requested) ? requested : "");
  const [caseId, setCaseId] = useState(data.cases.some((c) => c.id === params.get("vorgang")) ? params.get("vorgang")! : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!type) return setErrors({ "type-schreiben": "Bitte wählen Sie die Art Ihrer Anfrage." });
    setErrors({});
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/api/portal/applications", { method: "POST", json: { type, caseId: caseId || undefined } });
      await reload();
      router.push(`/portal/anfragen/${id}`);
    } catch (error) { setFailure(errorText(error)); setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Neue Anfrage" intro="Schritt 1: Wobei sollen wir helfen? Es wird noch nichts gesendet." />
      <Notice>{DISCLAIMER} Wir geben keine Rechtsberatung.</Notice>
      <form className="cbp-stack" onSubmit={start} noValidate>
        <ErrorSummary errors={errors} />
        {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
        <fieldset className="cbp-stack-s">
          <legend style={{ marginBottom: ".75rem" }}>Art der Anfrage</legend>
          {(Object.keys(APPLICATION_TYPES) as PortalApplicationType[]).map((key) => (
            <label key={key} className="cbp-choice">
              <input id={`type-${key}`} type="radio" name="type" value={key} checked={type === key} onChange={() => setType(key)} />
              <span><strong>{APPLICATION_TYPES[key].title}</strong><br /><span className="cbp-muted cbp-small">{APPLICATION_TYPES[key].summary}</span></span>
            </label>
          ))}
        </fieldset>
        <Field id="vorgang" label="Vorgang">{(p) => (
          <select {...p} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">Neuen Vorgang anlegen</option>
            {data.cases.filter((c) => c.status === "open").map((c) => <option key={c.id} value={c.id}>{c.title} ({c.reference})</option>)}
          </select>
        )}</Field>
        <div><Button type="submit" busy={busy}>Weiter zu den Angaben</Button></div>
      </form>
    </>
  );
}

function ApplicationFields({ fields, data, errors, onChange }: { fields: PortalField[]; data: Record<string, string>; errors: Record<string, string>; onChange: (name: string, value: string) => void }) {
  return fields.map((field) => (
    <Field key={field.name} id={field.name} label={field.label} hint={field.hint} error={errors[field.name]} required={field.required}>
      {(props) => {
        const common = { ...props, value: data[field.name] ?? "", onChange: (e: { target: { value: string } }) => onChange(field.name, e.target.value) };
        if (field.kind === "textarea") return <textarea {...common} maxLength={field.max} />;
        if (field.kind === "select") return <select {...common}><option value="">Bitte wählen</option>{field.options!.map((o) => <option key={o}>{o}</option>)}</select>;
        return <input {...common} type={field.kind} maxLength={field.kind === "date" ? undefined : field.max} autoComplete={field.kind === "tel" ? "tel" : "off"} />;
      }}
    </Field>
  ));
}

export function ApplicationDetail({ id }: { id: string }) {
  const { data } = usePortal();
  const application = data.applications.find((a) => a.id === id);
  if (!application) return <EmptyState icon={Send} title="Anfrage nicht gefunden" text="Sie existiert nicht oder gehört nicht zu Ihrem Konto." action={<ButtonLink href="/portal/anfragen">Zur Übersicht</ButtonLink>} />;
  // A new server status remounts the form so it never keeps an outdated view.
  return <ApplicationView key={`${application.id}-${application.status}`} application={application} />;
}

function ApplicationView({ application }: { application: ApplicationDto }) {
  const { data, reload } = usePortal();
  const router = useRouter();
  const definition = APPLICATION_TYPES[application.type];
  const editable = isEditable(application.status);
  const [values, setValues] = useState(application.data);
  const [revision, setRevision] = useState(application.revision);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [saved, setSaved] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"" | "withdraw" | "delete">("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(cleanData(application.type, values)) !== JSON.stringify(cleanData(application.type, application.data));

  const documents = data.documents.filter((d) => d.applicationId === application.id);
  const events = data.events.filter((e) => e.applicationId === application.id);
  const question = events.filter((e) => e.toStatus === "needs_info").at(-1)?.note;
  const reference = data.cases.find((c) => c.id === application.caseId)?.reference;

  useEffect(() => {
    if (!editable || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editable, dirty]);

  /** Saves and returns the new revision, or null on failure. */
  async function save(): Promise<number | null> {
    setFailure("");
    setSaved("");
    const clean = cleanData(application.type, values);
    const invalid = fieldErrors(application.type, clean);
    setErrors(invalid);
    if (Object.keys(invalid).length) return null;
    try {
      const result = await api<{ revision: number }>(`/api/portal/applications/${application.id}`, { method: "PATCH", json: { data: clean, revision } });
      setRevision(result.revision);
      await reload();
      return result.revision;
    } catch (error) { setFailure(errorText(error)); return null; }
  }

  async function saveDraft() {
    setBusy(true);
    if ((await save()) !== null) setSaved("Gespeichert. Noch nicht gesendet.");
    setBusy(false);
  }

  async function toReview(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if ((await save()) !== null) {
      const missing = missingItems(application.type, cleanData(application.type, values), documents.length);
      setErrors(Object.fromEntries(missing.map((m) => [m.field, `${m.label}: Diese Angabe fehlt.`])));
      if (!missing.length) { setStep("review"); setConfirmed(false); setTimeout(() => heading.current?.focus()); }
    }
    setBusy(false);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!confirmed) return setErrors({ bestaetigung: "Bitte bestätigen Sie, dass Sie Ihre Angaben geprüft haben." });
    setErrors({});
    setFailure("");
    setBusy(true);
    try {
      await api(`/api/portal/applications/${application.id}/submit`, { method: "POST", json: { confirm: true, revision } });
      await reload();
    } catch (error) { setFailure(errorText(error)); await reload(); }
    finally { setBusy(false); }
  }

  async function act() {
    setBusy(true);
    setFailure("");
    try {
      if (confirmAction === "delete") {
        await api(`/api/portal/applications/${application.id}`, { method: "DELETE" });
        router.push("/portal/anfragen");
      } else {
        await api(`/api/portal/applications/${application.id}/withdraw`, { method: "POST" });
      }
      await reload();
    } catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); setConfirmAction(""); }
  }

  const answers = (
    <dl className="cbp-terms">
      {definition.fields.map((f) => (
        <div key={f.name}><dt>{f.label}</dt><dd>{values[f.name] ? (f.kind === "date" ? formatDay(values[f.name]) : values[f.name]) : "keine Angabe"}</dd></div>
      ))}
      <div><dt>Dokumente</dt><dd>{documents.length ? documents.map((d) => d.filename).join("\n") : "keine"}</dd></div>
    </dl>
  );

  return (
    <>
      <PageHeader title={definition.title} intro={`Vorgang ${reference ?? ""}`} actions={<StatusBadge status={application.status} />} />

      {application.status === "submitted" && application.submittedAt ? (
        <Notice tone="ok" role="status"><strong>Eingangsbestätigung:</strong> Bei CollaBrains eingegangen am {formatDateTime(application.submittedAt)}. {DISCLAIMER}</Notice>
      ) : <Notice tone={STATUS[application.status].tone}>{STATUS[application.status].meaning}</Notice>}
      {application.status === "needs_info" && question && <Notice tone="warn"><strong>Rückfrage von CollaBrains:</strong><p className="cbp-pre">{question}</p></Notice>}
      {failure && <Notice tone="danger" role="alert">{failure}</Notice>}

      {editable && (
        <ol className="cbp-steps" aria-label="Fortschritt">
          <li>1. Art gewählt</li>
          <li aria-current={step === "edit" ? "step" : undefined}>2. Angaben und Unterlagen</li>
          <li aria-current={step === "review" ? "step" : undefined}>3. Prüfen und senden</li>
        </ol>
      )}

      {editable && step === "edit" && (
        <>
          <ErrorSummary errors={errors} />
          <form id="angaben" className="cbp-card cbp-stack-s" onSubmit={toReview} noValidate>
            <h2>Ihre Angaben</h2>
            <ApplicationFields fields={definition.fields} data={values} errors={errors} onChange={(name, value) => { setValues((v) => ({ ...v, [name]: value })); setSaved(""); }} />
          </form>
          <Card title={definition.documentRequired ? "Unterlagen (mindestens eine)" : "Unterlagen (freiwillig)"} id="unterlagen">
            {errors.dokument && <p className="cbp-error-text">{errors.dokument}</p>}
            <DocumentList documents={documents} />
            <UploadForm caseId={application.caseId} applicationId={application.id} />
          </Card>
          {saved && <Notice tone="ok" role="status">{saved}</Notice>}
          <div className="cbp-row">
            <button type="submit" form="angaben" className="cbp-button" disabled={busy}>Weiter zum Prüfen</button>
            <Button variant="secondary" disabled={busy} onClick={() => void saveDraft()}>Als Entwurf speichern</Button>
          </div>
        </>
      )}

      {editable && step === "review" && (
        <form className="cbp-stack" onSubmit={send} noValidate>
          <div ref={heading} tabIndex={-1}><Card title="Bitte prüfen Sie Ihre Angaben" id="review">{answers}</Card></div>
          <ErrorSummary errors={errors} />
          <Notice>Mit dem Senden erhält CollaBrains Ihre Angaben und die genannten Dokumente. {DISCLAIMER} Gesendete Dokumente und der Verlauf bleiben gespeichert.</Notice>
          <label className="cbp-choice"><input id="bestaetigung" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} aria-invalid={Boolean(errors.bestaetigung)} />Ich habe meine Angaben geprüft.</label>
          <div className="cbp-row">
            <Button type="submit" busy={busy}>Verbindlich an CollaBrains senden</Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setStep("edit"); setErrors({}); }}>Zurück zum Bearbeiten</Button>
          </div>
        </form>
      )}

      {!editable && <Card title={application.submittedAt ? "Ihre gesendeten Angaben" : "Ihre Angaben"} id="answers">{answers}{documents.length > 0 && <DocumentList documents={documents} />}</Card>}

      <Card title="Verlauf" id="history">
        <ol className="cbp-list">
          {events.map((e) => (
            <li key={e.id}>
              <strong>{e.toStatus === "draft" ? "Entwurf angelegt" : STATUS[e.toStatus].label}</strong>
              <p className="cbp-muted cbp-small">{formatDateTime(e.createdAt)} · {e.actor === "staff" ? "durch CollaBrains" : "durch Sie"}</p>
              {e.note && <p className="cbp-pre">{e.note}</p>}
              {e.snapshot && (
                <details className="cbp-small"><summary>Gesendete Fassung anzeigen</summary>
                  <dl className="cbp-terms" style={{ marginTop: ".5rem" }}>
                    {definition.fields.filter((f) => e.snapshot!.data[f.name]).map((f) => <div key={f.name}><dt>{f.label}</dt><dd>{f.kind === "date" ? formatDay(e.snapshot!.data[f.name]) : e.snapshot!.data[f.name]}</dd></div>)}
                    <div><dt>Dokumente</dt><dd>{e.snapshot.documents.map((d) => d.filename).join("\n") || "keine"}</dd></div>
                  </dl>
                </details>
              )}
            </li>
          ))}
        </ol>
      </Card>

      {(application.status === "draft" || canTransition("user", application.status, "withdrawn")) && (
        <div className="cbp-row">
          {confirmAction ? (
            <>
              <span>{confirmAction === "delete" ? "Entwurf wirklich löschen?" : "Anfrage wirklich zurückziehen?"}</span>
              <Button variant="danger" busy={busy} onClick={() => void act()}>Ja, {confirmAction === "delete" ? "löschen" : "zurückziehen"}</Button>
              <Button variant="secondary" onClick={() => setConfirmAction("")}>Abbrechen</Button>
            </>
          ) : (
            <Button variant="danger" onClick={() => setConfirmAction(application.status === "draft" ? "delete" : "withdraw")}>{application.status === "draft" ? "Entwurf löschen" : "Anfrage zurückziehen"}</Button>
          )}
        </div>
      )}
    </>
  );
}
