import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock, Mail, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerLocale } from "@/i18n/server";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { SupportContactCard } from "@/components/support/support-contact-card";
import { SupportFaq } from "@/components/support/support-faq";
import { Card } from "@/components/ui";
import { COMPANY_LEGAL } from "@/config/company";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support & Hilfe | CollaBrains PostAI" };

export default async function SupportPage() {
  const [user, locale] = await Promise.all([getCurrentUser(), getServerLocale()]);
  const isDe = locale === "de";

  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:py-16">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {isDe ? "Zurück zur Startseite" : "Terug naar home"}
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Support &amp; Self-Service</p>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
              {isDe ? "Wie können wir helfen?" : "Waarmee kunnen we helpen?"}
            </h1>
            <p className="mt-2 max-w-2xl text-base text-mute">
              {isDe
                ? "Antworten auf die wichtigsten Fragen, aktueller Systemstatus und direkter Kontakt zu unserem Team."
                : "Antwoorden op de belangrijkste vragen, actuele systeemstatus en direct contact met ons team."}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="size-3.5" aria-hidden />
            {isDe ? "Systeme erreichbar" : "Systemen actief"}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="cb-card flex items-start gap-3 p-4">
            <Clock className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <div>
              <p className="text-xs font-bold text-ink">{isDe ? "Reaktionszeit" : "Reactietijd"}</p>
              <p className="mt-0.5 text-xs text-mute">{COMPANY_LEGAL.responseSla[isDe ? "de" : "nl"]}</p>
            </div>
          </div>
          <div className="cb-card flex items-start gap-3 p-4">
            <Mail className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <div>
              <p className="text-xs font-bold text-ink">E-Mail</p>
              <a href={`mailto:${COMPANY_LEGAL.supportEmail}`} className="mt-0.5 block text-xs font-semibold text-accent hover:underline">
                {COMPANY_LEGAL.supportEmail}
              </a>
            </div>
          </div>
          <div className="cb-card flex items-start gap-3 p-4">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <div>
              <p className="text-xs font-bold text-ink">{isDe ? "Rechtliches" : "Juridisch"}</p>
              <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs font-semibold text-accent">
                <Link href="/agb" className="hover:underline">AGB</Link>
                <Link href="/widerrufsrecht" className="hover:underline">{isDe ? "Widerruf" : "Herroeping"}</Link>
                <Link href="/datenschutz" className="hover:underline">{isDe ? "Datenschutz" : "Privacy"}</Link>
              </div>
            </div>
          </div>
        </div>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-ink">{isDe ? "Häufige Fragen" : "Veelgestelde vragen"}</h2>
          <SupportFaq />
        </section>

        <Card className="space-y-4 p-6 sm:p-8">
          <div>
            <h2 className="text-xl font-semibold text-ink">{isDe ? "Kontaktformular" : "Contactformulier"}</h2>
            <p className="mt-1 text-sm text-mute">
              {isDe
                ? "Spam-geschützt und direkt in unserer Support-Inbox. Keine Weitergabe an Dritte."
                : "Spam-beveiligd en direct in onze support-inbox. Geen deling met derden."}
            </p>
          </div>
          <SupportContactCard />
        </Card>
      </div>
    </MarketingShell>
  );
}
