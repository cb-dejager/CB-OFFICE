"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import type { LegalLocale } from "./legal-shell";

export function WiderrufForm({ locale }: { locale: LegalLocale }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [address, setAddress] = useState("");
  const [reason, setReason] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const copy = {
    de: {
      heading: "Digitales Widerrufsformular",
      intro: "Sie können Ihren Vertrag (sofern der Druck- oder Versandauftrag noch nicht vollständig ausgeführt wurde) hier direkt widerrufen.",
      name: "Vor- und Nachname",
      email: "E-Mail-Adresse",
      orderRef: "Bestellnummer (falls vorhanden)",
      address: "Anschrift des Verbrauchers",
      reason: "Kurze Nachricht (optional)",
      submit: "Widerruf absenden",
      ok: "Ihr Widerruf wurde gespeichert. Referenz:",
      err: "Bitte prüfen Sie Ihre Angaben und versuchen Sie es erneut.",
    },
    nl: {
      heading: "Digitaal herroepingsformulier",
      intro: "Je kunt je bestelling hier direct herroepen (mits het druk- of verzendproces nog niet volledig is uitgevoerd).",
      name: "Voor- en achternaam",
      email: "E-mailadres",
      orderRef: "Bestelnummer (indien beschikbaar)",
      address: "Adres",
      reason: "Korte toelichting (optioneel)",
      submit: "Herroeping versturen",
      ok: "Je herroeping is geregistreerd. Referentie:",
      err: "Controleer je gegevens en probeer het opnieuw.",
    },
    en: {
      heading: "Digital Withdrawal Form",
      intro: "You may submit a withdrawal request here if printing or dispatch has not yet been fully completed.",
      name: "Full name",
      email: "Email address",
      orderRef: "Order reference (if available)",
      address: "Consumer address",
      reason: "Message (optional)",
      submit: "Submit withdrawal",
      ok: "Your withdrawal request was recorded. Reference:",
      err: "Please check your details and try again.",
    },
  }[locale];

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/widerruf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, orderRef, address, reason, website, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; reference?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(copy.err);
        return;
      }
      setSubmittedRef(data.reference ?? "OK");
    } catch {
      setError(copy.err);
    } finally {
      setBusy(false);
    }
  }

  if (submittedRef) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden />
        <p>
          {copy.ok} <strong className="font-mono">{submittedRef}</strong>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-line bg-paper p-5">
      <h3 className="text-base font-semibold text-ink">{copy.heading}</h3>
      <p className="text-sm text-mute">{copy.intro}</p>
      {/* Honeypot field — hidden from humans */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="sr-only"
        aria-hidden="true"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.name} htmlFor="widerruf-name">
          <Input id="widerruf-name" required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={copy.email} htmlFor="widerruf-email">
          <Input id="widerruf-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={copy.orderRef} htmlFor="widerruf-order">
          <Input id="widerruf-order" value={orderRef} onChange={(e) => setOrderRef(e.target.value)} placeholder="PO-2026-..." />
        </Field>
        <Field label={copy.address} htmlFor="widerruf-address">
          <Input id="widerruf-address" required value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      </div>
      <Field label={copy.reason} htmlFor="widerruf-reason">
        <textarea
          id="widerruf-reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
        />
      </Field>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={busy} icon={<Send className="size-4" aria-hidden />}>
          {copy.submit}
        </Button>
      </div>
    </form>
  );
}
