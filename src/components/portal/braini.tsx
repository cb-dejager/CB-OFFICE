"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import type { BrainiAnswer } from "@/lib/portal/braini";
import { Badge, Button, errorText } from "./ui";

const AVATAR = "/logo/collabrains-partner-api-icon-512.png";
const SUGGESTIONS = [
  "Was ist der Stand meiner Anfrage?",
  "Was fehlt noch?",
  "DIN lang oder C4 Umschlag?",
  "Was kostet ein Brief?",
];
type Entry = { id: number; question: string; answer?: BrainiAnswer; error?: string };

export function Braini({
  open,
  onOpenChange,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: () => Promise<void>;
}) {
  const pathname = usePathname();
  const applicationId = /^\/portal\/anfragen\/([0-9a-f-]{36})$/.exec(pathname)?.[1];
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const counter = useRef(0);

  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    // Show the start of the newest answer, not its end.
    const last = log.current?.querySelectorAll(".cbp-braini-question");
    last?.[last.length - 1]?.scrollIntoView({ block: "nearest" });
  }, [entries]);

  async function ask(question: string) {
    const value = question.trim();
    if (value.length < 2 || busy) return;
    const id = ++counter.current;
    setBusy(true);
    setText("");
    // The pressed button is disabled or gone afterwards; keep focus inside the dialog so Escape works.
    input.current?.focus();
    setEntries((list) => [...list, { id, question: value }]);
    try {
      const answer = await api<BrainiAnswer>("/api/portal/braini", {
        method: "POST",
        json: { question: value, applicationId },
      });
      setEntries((list) => list.map((e) => (e.id === id ? { ...e, answer } : e)));
    } catch (error) {
      setEntries((list) => list.map((e) => (e.id === id ? { ...e, error: errorText(error) } : e)));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button ref={toggle} type="button" className="cbp-braini-toggle" onClick={() => onOpenChange(true)} aria-haspopup="dialog">
        <Image src={AVATAR} alt="" width={48} height={48} className="cbp-braini-avatar" />
        <span>Braini fragen</span>
      </button>
    );
  }

  return (
    <div
      className="cbp-braini"
      role="dialog"
      aria-labelledby="braini-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onOpenChange(false);
      }}
    >
      <div className="cbp-braini-head">
        <Image src={AVATAR} alt="Braini, der CollaBrains-Roboter" width={44} height={44} className="cbp-braini-avatar" />
        <div>
          <h2 id="braini-title">Braini</h2>
          <p className="cbp-small">Sofort-Hilfe · erklärt, entscheidet nichts</p>
        </div>
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Braini schließen">
          <X size={22} aria-hidden />
        </button>
      </div>
      <div className="cbp-braini-log" ref={log} role="log" aria-live="polite" aria-label="Gesprächsverlauf" tabIndex={0}>
        <div className="cbp-braini-answer">
          <p>
            Hallo, ich bin Braini. Ich zeige Ihren gespeicherten Stand, nenne fehlende Angaben und erkläre Preise,
            Umschläge, Gutscheincodes und den Ablauf. Ich sende nichts ab und bestätige keine Genehmigungen.
          </p>
          <p className="cbp-muted cbp-small">
            Ihre Fragen werden nicht gespeichert – nur freiwillige Daumen-Bewertungen je Thema.
          </p>
          <div className="cbp-row">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="cbp-chip" onClick={() => void ask(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        {entries.map((entry) => (
          <div key={entry.id} className="cbp-stack-s">
            <p className="cbp-braini-question">
              <span className="cbp-sr">Ihre Frage: </span>
              {entry.question}
            </p>
            {entry.answer && <Answer question={entry.question} answer={entry.answer} onSent={onSent} />}
            {entry.error && (
              <div className="cbp-braini-answer" role="alert">
                <p>{entry.error}</p>
              </div>
            )}
            {!entry.answer && !entry.error && <p className="cbp-muted">Braini sieht nach …</p>}
          </div>
        ))}
      </div>
      <form
        className="cbp-braini-form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <div className="cbp-field">
          <label htmlFor="braini-input" className="cbp-small">
            Ihre Frage an Braini
          </label>
          <div className="cbp-row" style={{ flexWrap: "nowrap" }}>
            <input
              ref={input}
              id="braini-input"
              value={text}
              maxLength={500}
              autoComplete="off"
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" disabled={busy || text.trim().length < 2}>
              Fragen
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Answer({ question, answer, onSent }: { question: string; answer: BrainiAnswer; onSent: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "confirm" | "sending" | "sent">("idle");
  const [body, setBody] = useState(question);
  const [error, setError] = useState("");
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [voting, setVoting] = useState(false);

  async function handover() {
    setState("sending");
    setError("");
    try {
      await api("/api/portal/messages", { method: "POST", json: { subject: "Frage aus dem Braini-Gespräch", body } });
      setState("sent");
      await onSent();
    } catch (cause) {
      setState("confirm");
      setError(errorText(cause));
    }
  }

  async function sendFeedback(rating: "up" | "down") {
    if (vote || voting) return;
    setVoting(true);
    try {
      await api("/api/portal/braini/feedback", {
        method: "POST",
        json: {
          intent: answer.intent,
          topic: answer.topic,
          rating,
          locale: answer.locale,
        },
      });
    } catch {
      // Keep the UI calm even if telemetry is temporarily unavailable.
    } finally {
      setVote(rating);
      setVoting(false);
    }
  }

  const isNl = answer.locale === "nl";

  return (
    <div className="cbp-braini-answer">
      {answer.humanCheck && (
        <p>
          <Badge tone="warn">Bitte durch einen Menschen prüfen</Badge>
        </p>
      )}
      {answer.paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <div className="cbp-small">
        <strong>Quelle:</strong>{" "}
        {answer.sources.length ? (
          <ul style={{ margin: ".25rem 0 0", paddingLeft: "1.1rem" }}>
            {answer.sources.map((s, i) => (
              <li key={i}>
                <Link href={s.href}>{s.label}</Link> — {s.detail}
              </li>
            ))}
          </ul>
        ) : (
          "Fester Hilfetext von CollaBrains, keine Angaben zu einem Vorgang."
        )}
      </div>
      {answer.links.length > 0 && (
        <div className="cbp-row">
          {answer.links.map((l) => (
            <Link key={l.href} href={l.href} className="cbp-small">
              {l.label}
            </Link>
          ))}
        </div>
      )}
      <div className="cbp-braini-foot">
        {state === "idle" ? (
          <button type="button" className="cbp-chip" onClick={() => setState("confirm")}>
            {answer.offerHandover ? "An eine Person weitergeben" : "Trotzdem eine Person fragen"}
          </button>
        ) : (
          <span />
        )}
        <div className="cbp-braini-feedback" role="group" aria-label={isNl ? "Beoordeel antwoord" : "Antwort bewerten"}>
          {vote && <span className="cbp-braini-thanks">{isNl ? "Bedankt" : "Danke"}</span>}
          <button
            type="button"
            className={`cbp-thumb${vote === "up" ? " is-up" : ""}`}
            aria-label={isNl ? "Nuttig antwoord" : "Hilfreiche Antwort"}
            aria-pressed={vote === "up"}
            disabled={voting || vote !== null}
            onClick={() => void sendFeedback("up")}
          >
            <ThumbsUp size={12} aria-hidden />
          </button>
          <button
            type="button"
            className={`cbp-thumb${vote === "down" ? " is-down" : ""}`}
            aria-label={isNl ? "Kan beter" : "Nicht hilfreich"}
            aria-pressed={vote === "down"}
            disabled={voting || vote !== null}
            onClick={() => void sendFeedback("down")}
          >
            <ThumbsDown size={12} aria-hidden />
          </button>
        </div>
      </div>
      {(state === "confirm" || state === "sending") && (
        <div className="cbp-field">
          <label htmlFor="braini-handover">Ihre Nachricht an CollaBrains</label>
          <textarea id="braini-handover" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
          {error && (
            <p className="cbp-error-text" role="alert">
              {error}
            </p>
          )}
          <div className="cbp-row">
            <Button busy={state === "sending"} disabled={body.trim().length < 5} onClick={() => void handover()}>
              Nachricht senden
            </Button>
            <Button variant="secondary" onClick={() => setState("idle")}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}
      {state === "sent" && (
        <p role="status">
          <Badge tone="ok">Nachricht gesendet</Badge> Sie finden sie im <Link href="/portal/postfach">Postfach</Link>.
        </p>
      )}
    </div>
  );
}
