"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { formatDateTime, formatDay, isValidDay } from "@/lib/portal/model";
import { usePortal } from "./data";
import { Badge, Button, Card, ErrorSummary, Field, Notice, PageHeader, errorText } from "./ui";

export function Dates() {
  const { data, reload } = usePortal();
  const [deadline, setDeadline] = useState({ title: "", dueOn: "" });
  const [request, setRequest] = useState({ topic: "", preferredDate: "", slot: "vormittag", channel: "telefon" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setFailure("");
    setDone("");
    try { await action(); setDone(success); await reload(); }
    catch (error) { setFailure(errorText(error)); }
    finally { setBusy(false); }
  }

  function addDeadline(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!deadline.title.trim()) next["deadline-title"] = "Bitte benennen Sie die Frist.";
    if (!isValidDay(deadline.dueOn)) next["deadline-date"] = "Bitte geben Sie das Datum der Frist ein.";
    setErrors(next);
    if (Object.keys(next).length) return;
    // Reuses the existing deadline service, so PostAI and the portal share one calendar.
    void run(async () => { await api("/api/deadlines", { method: "POST", json: deadline }); setDeadline({ title: "", dueOn: "" }); }, "Frist gespeichert.");
  }

  function requestAppointment(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (request.topic.trim().length < 3) next.topic = "Bitte nennen Sie das Thema.";
    if (!isValidDay(request.preferredDate) || request.preferredDate <= data.today) next.preferredDate = "Bitte wählen Sie ein Datum ab morgen.";
    setErrors(next);
    if (Object.keys(next).length) return;
    void run(async () => { await api("/api/portal/appointments", { method: "POST", json: request }); setRequest((r) => ({ ...r, topic: "", preferredDate: "" })); }, "Terminwunsch gesendet. Er ist noch nicht bestätigt.");
  }

  return (
    <>
      <PageHeader title="Termine und Fristen" intro="Fristen tragen Sie selbst ein. Termine gelten erst, wenn CollaBrains sie bestätigt." />
      <Notice tone="warn">CollaBrains berechnet keine gesetzlichen Fristen und versendet keine Erinnerungen aus diesem Portal. Maßgeblich ist Ihr Originalschreiben.</Notice>
      <ErrorSummary errors={errors} />
      {failure && <Notice tone="danger" role="alert">{failure}</Notice>}
      {done && <Notice tone="ok" role="status">{done}</Notice>}

      <Card title="Fristen" id="deadlines">
        {data.deadlines.length === 0 ? <p className="cbp-muted">Noch keine Fristen eingetragen.</p> : (
          <ul className="cbp-list">
            {data.deadlines.map((d) => (
              <li key={d.id} className="cbp-row cbp-between">
                <div className="cbp-break"><strong>{formatDay(d.dueOn)}</strong> · {d.title}</div>
                <Badge tone={d.completed ? "ok" : d.dueOn < data.today ? "danger" : "warn"}>{d.completed ? "Erledigt" : d.dueOn < data.today ? "Datum vorbei" : "Offen"}</Badge>
              </li>
            ))}
          </ul>
        )}
        <form className="cbp-stack-s" onSubmit={addDeadline} noValidate>
          <h3>Frist eintragen</h3>
          <Field id="deadline-title" label="Bezeichnung" error={errors["deadline-title"]} required>{(p) => <input {...p} maxLength={180} value={deadline.title} onChange={(e) => setDeadline({ ...deadline, title: e.target.value })} />}</Field>
          <Field id="deadline-date" label="Datum" error={errors["deadline-date"]} required>{(p) => <input {...p} type="date" value={deadline.dueOn} onChange={(e) => setDeadline({ ...deadline, dueOn: e.target.value })} />}</Field>
          <div><Button type="submit" variant="secondary" busy={busy}>Frist speichern</Button></div>
        </form>
      </Card>

      <Card title="Termine" id="appointments">
        {data.appointments.length === 0 ? <p className="cbp-muted">Keine Termine oder Terminwünsche.</p> : (
          <ul className="cbp-list">
            {data.appointments.map((a) => (
              <li key={a.id} className="cbp-row cbp-between">
                <div className="cbp-break">
                  <strong>{a.topic}</strong>
                  <p className="cbp-muted cbp-small">{a.confirmedFor ? formatDateTime(a.confirmedFor) : `Wunsch: ${formatDay(a.preferredDate)}, ${a.slot}`} · {a.channel === "video" ? "Video" : "Telefon"}</p>
                </div>
                <div className="cbp-row">
                  <Badge tone={a.status === "confirmed" ? "ok" : a.status === "requested" ? "warn" : "neutral"}>{a.status === "confirmed" ? "Bestätigt" : a.status === "requested" ? "Noch nicht bestätigt" : "Abgesagt"}</Badge>
                  {a.status !== "cancelled" && <Button variant="danger" disabled={busy} aria-label={`Termin „${a.topic}“ absagen`} onClick={() => void run(() => api(`/api/portal/appointments/${a.id}`, { method: "DELETE" }), "Termin abgesagt.")}>Absagen</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <form className="cbp-stack-s" onSubmit={requestAppointment} noValidate>
          <h3>Termin anfragen</h3>
          <Field id="topic" label="Thema" error={errors.topic} required>{(p) => <input {...p} maxLength={160} value={request.topic} onChange={(e) => setRequest({ ...request, topic: e.target.value })} />}</Field>
          <Field id="preferredDate" label="Wunschdatum" error={errors.preferredDate} required>{(p) => <input {...p} type="date" min={data.today} value={request.preferredDate} onChange={(e) => setRequest({ ...request, preferredDate: e.target.value })} />}</Field>
          <div className="cbp-grid">
            <Field id="slot" label="Tageszeit">{(p) => <select {...p} value={request.slot} onChange={(e) => setRequest({ ...request, slot: e.target.value })}><option value="vormittag">Vormittag</option><option value="nachmittag">Nachmittag</option></select>}</Field>
            <Field id="channel" label="Art">{(p) => <select {...p} value={request.channel} onChange={(e) => setRequest({ ...request, channel: e.target.value })}><option value="telefon">Telefon</option><option value="video">Video</option></select>}</Field>
          </div>
          <div><Button type="submit" busy={busy}>Termin anfragen</Button></div>
        </form>
      </Card>
    </>
  );
}
