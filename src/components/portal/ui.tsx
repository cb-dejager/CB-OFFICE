"use client";

/** CollaBrains portal components. Every module is assembled from these. */
import Link from "next/link";
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ApiError } from "@/lib/api-client";
import { STATUS, type PortalApplicationStatus, type Tone } from "@/lib/portal/model";

export function PageHeader({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="cbp-row cbp-between">
      <div className="cbp-stack-s cbp-break"><h1>{title}</h1>{intro && <p className="cbp-muted">{intro}</p>}</div>
      {actions}
    </header>
  );
}

export function Card({ title, children, id }: { title?: string; children: ReactNode; id?: string }) {
  return <section className="cbp-card cbp-stack-s" aria-labelledby={id}>{title && <h2 id={id}>{title}</h2>}{children}</section>;
}

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className="cbp-badge" data-tone={tone}>{children}</span>;
}

export const StatusBadge = ({ status }: { status: PortalApplicationStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;

const NOTICE_ICON: Record<Tone, LucideIcon> = { neutral: Info, info: Info, ok: CircleCheck, warn: TriangleAlert, danger: CircleAlert };

export function Notice({ tone = "info", children, role }: { tone?: Tone; children: ReactNode; role?: "status" | "alert" }) {
  const Icon = NOTICE_ICON[tone];
  return <div className="cbp-notice" data-tone={tone} role={role}><Icon size={20} aria-hidden /><div className="cbp-break">{children}</div></div>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; busy?: boolean };

export function Button({ variant = "primary", busy, disabled, children, type = "button", ...rest }: ButtonProps) {
  return <button {...rest} type={type} className="cbp-button" data-variant={variant} disabled={disabled || busy} aria-busy={busy || undefined}>{busy ? "Bitte warten …" : children}</button>;
}

export function ButtonLink({ href, variant = "primary", children }: { href: string; variant?: "primary" | "secondary"; children: ReactNode }) {
  return <Link href={href} className="cbp-button" data-variant={variant}>{children}</Link>;
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="cbp-card cbp-empty">
      <span className="cbp-entry-icon"><Icon size={22} aria-hidden /></span>
      <h2>{title}</h2>
      <p className="cbp-muted">{text}</p>
      {action}
    </div>
  );
}

type ControlProps = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined; required: boolean | undefined };

export function Field({ id, label, hint, error, required, children }: { id: string; label: string; hint?: string; error?: string; required?: boolean; children: (props: ControlProps) => ReactNode }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="cbp-field">
      <label htmlFor={id}>{label}{required === false && <span className="cbp-muted"> (freiwillig)</span>}</label>
      {hint && <span id={`${id}-hint`} className="cbp-muted cbp-small">{hint}</span>}
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": describedBy, required: required || undefined })}
      {error && <span id={`${id}-error`} className="cbp-error-text">{error}</span>}
    </div>
  );
}

/** Receives focus when errors appear and links each message to its field. */
export function ErrorSummary({ errors }: { errors: Record<string, string> }) {
  const ref = useRef<HTMLDivElement>(null);
  const entries = Object.entries(errors);
  const key = entries.map(([name]) => name).join();
  useEffect(() => { if (key) ref.current?.focus(); }, [key]);
  if (!entries.length) return null;
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="cbp-notice" data-tone="danger">
      <CircleAlert size={20} aria-hidden />
      <div>
        <strong>Bitte prüfen Sie Ihre Angaben:</strong>
        <ul>{entries.map(([name, message]) => <li key={name}><a href={`#${name}`} style={{ color: "inherit" }} onClick={(e) => { e.preventDefault(); document.getElementById(name)?.focus(); }}>{message}</a></li>)}</ul>
      </div>
    </div>
  );
}

const ERRORS: Record<string, string> = {
  unauthorized: "Ihre Anmeldung ist abgelaufen. Bitte melden Sie sich erneut an.",
  forbidden: "Diese Aktion wurde aus Sicherheitsgründen abgelehnt.",
  not_found: "Dieser Eintrag wurde nicht gefunden.",
  invalid_input: "Die Angaben konnten nicht verarbeitet werden. Bitte prüfen Sie sie.",
  conflict: "Der Eintrag wurde inzwischen geändert. Bitte laden Sie die Seite neu und prüfen Sie den Stand.",
  invalid_transition: "Dieser Schritt ist beim aktuellen Status nicht möglich.",
  incomplete: "Es fehlen noch Pflichtangaben oder Unterlagen. Es wurde nichts gesendet.",
  note_required: "Für diesen Schritt ist eine Erläuterung erforderlich.",
  not_editable: "Dieser Eintrag kann nicht mehr geändert werden.",
  too_many_requests: "Zu viele Vorgänge in kurzer Zeit. Bitte versuchen Sie es später erneut.",
  attachment_too_large: "Die Datei ist größer als 8 MB.",
  attachment_unsupported: "Dieses Dateiformat wird nicht unterstützt. Erlaubt sind PDF, JPG und PNG.",
  quota_exceeded: "Die maximale Anzahl an Dokumenten ist erreicht.",
  document_locked: "Gesendete Dokumente können nicht einzeln gelöscht werden.",
  document_unavailable: "Der Dokumentenspeicher ist zurzeit nicht verfügbar. Es wurde nichts gespeichert.",
  source_integrity_error: "Dieses Dokument ist beschädigt und wird nicht ausgeliefert. Bitte wenden Sie sich an uns.",
  date_in_past: "Bitte wählen Sie ein Datum in der Zukunft.",
  case_has_running_application: "Der Vorgang hat noch eine laufende Anfrage und kann nicht abgeschlossen werden.",
};

export function errorText(error: unknown): string {
  if (error instanceof ApiError && ERRORS[error.code]) return ERRORS[error.code];
  return "Das hat nicht funktioniert. Bitte prüfen Sie Ihre Verbindung und den angezeigten Stand, bevor Sie es erneut versuchen.";
}
