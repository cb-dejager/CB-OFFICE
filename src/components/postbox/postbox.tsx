"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, FileText, Mail, Plus, RefreshCw, Upload } from "lucide-react";
import { LetterStatusBadge, OrderStatusBadge } from "@/components/status-badges";
import { useCollection } from "@/hooks/use-collection";
import { useI18n } from "@/i18n/provider";
import { formatDate } from "@/lib/format";
import type { LetterDto, OrderDto } from "@/lib/types";

type UploadDraft = { id: string; filename: string; createdAt: string };

/** Aggregates existing owner-scoped APIs; details and actions stay on existing pages. */
export function Postbox() {
  const { locale } = useI18n();
  const de = locale === "de";
  const letters = useCollection<LetterDto>("/api/letters");
  const uploads = useCollection<UploadDraft>("/api/letter-drafts");
  const orders = useCollection<OrderDto>("/api/orders");
  const title = de ? "Meine Post" : "Mijn Post";
  const text = (status: string) => status === "loading" ? (de ? "Wird geladen…" : "Laden…") : status === "error" ? (de ? "Laden fehlgeschlagen." : "Laden mislukt.") : (de ? "Noch keine Einträge." : "Nog geen items.");
  function heading(label: string, href: string, action: string) {
    return <div className="flex items-center justify-between gap-3 border-b border-line pb-4"><h2 className="font-bold text-ink">{label}</h2><Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-accent-deep hover:underline">{action}<ArrowRight size={14} aria-hidden /></Link></div>;
  }
  function empty(status: string, retry: () => void) {
    return <div className="py-4 text-sm text-mute"><p>{text(status)}</p>{status === "error" && <button type="button" onClick={retry} className="mt-2 inline-flex items-center gap-1 font-semibold text-accent-deep underline"><RefreshCw size={14} aria-hidden />{de ? "Erneut versuchen" : "Opnieuw proberen"}</button>}</div>;
  }
  return <section className="mx-auto max-w-4xl space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">POSTAI</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">{title}</h1><p className="mt-2 text-sm leading-6 text-mute">{de ? "Entwürfe, hochgeladene Briefe und Bestellungen an einem Ort." : "Concepten, geüploade brieven en bestellingen op één plek."}</p></div><div className="flex flex-wrap items-center gap-3"><Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-accent-deep hover:bg-brand-50">{de ? "Übersicht" : "Overzicht"}</Link><Link href="/start" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-graphite px-5 text-sm font-bold text-white"><Plus size={17} aria-hidden />{de ? "Neu beginnen" : "Nieuw beginnen"}</Link></div></div>
    <div className="grid gap-4 md:grid-cols-2">
      <article className="rounded-[1.4rem] border border-line bg-white p-5">{heading(de ? "Briefentwürfe" : "Briefconcepten", "/brieven", de ? "Alle ansehen" : "Alles bekijken")}
        {letters.status !== "ready" || !letters.items.length ? empty(letters.status, () => void letters.reload()) : <ul className="divide-y divide-line">{letters.items.slice(0, 4).map((item) => <li key={item.id}><Link href={`/brieven/${item.id}`} className="flex min-w-0 items-center gap-3 py-3 hover:text-accent"><FileText size={18} className="shrink-0 text-accent" aria-hidden /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-ink">{item.title || (de ? "Ohne Titel" : "Zonder titel")}</span><span className="block text-xs text-mute">{formatDate(item.updatedAt, locale)}</span></span><LetterStatusBadge status={item.status} /></Link></li>)}</ul>}
      </article>
      <article className="rounded-[1.4rem] border border-line bg-white p-5">{heading(de ? "Hochgeladene PDFs" : "Geüploade PDF’s", "/brief-upload", de ? "Entwürfe öffnen" : "Concepten openen")}
        <p className="mt-3 text-xs leading-5 text-mute">{de ? "Vorläufige Entwürfe, noch keine Bestellungen." : "Voorlopige concepten, nog geen bestellingen."}</p>
        {uploads.status !== "ready" || !uploads.items.length ? empty(uploads.status, () => void uploads.reload()) : <ul className="divide-y divide-line">{uploads.items.slice(0, 4).map((item) => <li key={item.id}><Link href="/brief-upload" className="flex min-w-0 items-center gap-3 py-3"><Upload size={18} className="shrink-0 text-accent" aria-hidden /><span className="min-w-0"><span className="block truncate text-sm font-bold text-ink">{item.filename}</span><span className="block text-xs text-mute">{formatDate(item.createdAt, locale)}</span></span></Link></li>)}</ul>}
      </article>
      <article className="rounded-[1.4rem] border border-line bg-white p-5 md:col-span-2">{heading(de ? "Bestellungen" : "Bestellingen", "/bestellingen", de ? "Alle ansehen" : "Alles bekijken")}
        {orders.status !== "ready" || !orders.items.length ? empty(orders.status, () => void orders.reload()) : <ul className="divide-y divide-line">{orders.items.slice(0, 4).map((item) => <li key={item.id}><Link href="/bestellingen" className="flex min-w-0 items-center gap-3 py-3"><Mail size={18} className="shrink-0 text-accent" aria-hidden /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-ink">{item.snapshot.title}</span><span className="block text-xs text-mute">{formatDate(item.createdAt, locale)}{item.trackingCode ? (de ? " · Sendungsnummer verfügbar" : " · Track & trace beschikbaar") : ""}</span></span><OrderStatusBadge status={item.status} /></Link></li>)}</ul>}
      </article>
      <article className="rounded-[1.4rem] border border-line bg-white p-5">
        {heading(de ? "Fristen & Erinnerungen" : "Termijnen & herinneringen", "/agenda", de ? "Termine öffnen" : "Agenda openen")}
        <div className="mt-4 flex items-start gap-3 text-sm leading-6 text-mute">
          <CalendarDays size={19} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <p>{de ? "Antwortfristen verwalten, Erinnerungen setzen und Termine exportieren." : "Beheer reactietermijnen, stel herinneringen in en exporteer afspraken."}</p>
        </div>
      </article>
    </div>
  </section>;
}
