"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Mail } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { COMPANY_LEGAL } from "@/config/company";

export function SupportContactCard() {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [email, setEmail] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [topic, setTopic] = useState<"shipping" | "layout" | "voucher" | "billing" | "rdw" | "account" | "other">("shipping");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/support/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          topic,
          orderRef: orderRef.trim(),
          message: message.trim(),
          locale: isDe ? "de" : "nl",
          website,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; ticketId?: string };
      if (!res.ok || !data.ok) {
        setError(
          isDe
            ? "Bitte gib eine gültige E-Mail-Adresse und mindestens 10 Zeichen Nachricht ein."
            : "Vul een geldig e-mailadres en minimaal 10 tekens in.",
        );
        return;
      }
      setTicketId(data.ticketId ?? "OK");
    } catch {
      setError(
        isDe
          ? "Senden fehlgeschlagen. Bitte versuche es erneut oder schreibe an support@collabrains.nl."
          : "Verzenden mislukt. Probeer opnieuw of mail naar support@collabrains.nl.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (ticketId) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden />
        <div className="space-y-1">
          <p className="font-semibold">
            {isDe ? "Anfrage eingegangen" : "Vraag ontvangen"} · <span className="font-mono">{ticketId}</span>
          </p>
          <p className="text-xs text-emerald-800">{COMPANY_LEGAL.responseSla[isDe ? "de" : "nl"]}.</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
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
        <Field label={isDe ? "Deine E-Mail-Adresse" : "Je e-mailadres"} htmlFor="support-email">
          <Input
            id="support-email"
            type="email"
            required
            placeholder="name@beispiel.de"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label={isDe ? "Thema" : "Onderwerp"} htmlFor="support-topic">
          <select
            id="support-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value as typeof topic)}
            className="h-11 w-full rounded-xl border border-line-strong bg-white px-3.5 text-sm text-ink outline-none focus:border-accent"
          >
            <option value="shipping">{isDe ? "Versand & Abholung DE" : "Verzending & ophaling DE"}</option>
            <option value="layout">{isDe ? "PDF-Upload & DIN 5008" : "PDF-upload & DIN 5008"}</option>
            <option value="billing">{isDe ? "Rechnung & Zahlung" : "Factuur & betaling"}</option>
            <option value="voucher">{isDe ? "Gutschein / Referral" : "Gutschein / referral"}</option>
            <option value="rdw">{isDe ? "RDW-Fahrzeugmodul & APK" : "RDW-voertuigmodule & APK"}</option>
            <option value="account">{isDe ? "Konto & Anmeldung" : "Account & inloggen"}</option>
            <option value="other">{isDe ? "Sonstiges" : "Overig"}</option>
          </select>
        </Field>
      </div>
      <Field label={isDe ? "Bestellnummer (optional)" : "Bestelnummer (optioneel)"} htmlFor="support-order">
        <Input
          id="support-order"
          placeholder="PO-2026-..."
          value={orderRef}
          onChange={(e) => setOrderRef(e.target.value)}
        />
      </Field>
      <Field label={isDe ? "Deine Nachricht" : "Je vraag"} htmlFor="support-message">
        <textarea
          id="support-message"
          rows={4}
          minLength={10}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            isDe
              ? "Beschreibe kurz dein Anliegen (mind. 10 Zeichen)…"
              : "Beschrijf kort waarmee we je kunnen helpen (min. 10 tekens)…"
          }
          className="w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
        />
      </Field>
      {error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href={`mailto:${COMPANY_LEGAL.supportEmail}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-mute hover:text-ink"
        >
          <Mail className="size-3.5 text-accent" aria-hidden />
          {COMPANY_LEGAL.supportEmail}
        </a>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/probleem-melden"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-xs font-semibold text-ink transition hover:border-ink"
          >
            {isDe ? "Fehler melden" : "Probleem melden"}
          </Link>
          <Button type="submit" size="sm" variant="primary" loading={busy}>
            {isDe ? "Nachricht senden" : "Bericht versturen"}
            <ArrowRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>
    </form>
  );
}
