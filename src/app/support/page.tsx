import Link from "next/link";
import { ArrowLeft, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerT } from "@/i18n/server";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const [user, { locale, t }] = await Promise.all([getCurrentUser(), getServerT()]);
  const isDe = locale === "de";
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6 lg:py-16">
        <div>
          <Link href="/" className="flex w-fit items-center gap-1.5 text-sm font-semibold text-mute transition hover:text-ink">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("auth.backHome")}
          </Link>
          <p className="eyebrow mt-5">{isDe ? "Hilfe & Kontakt" : "Hulp & contact"}</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">{isDe ? "Wie können wir helfen?" : "Waarmee kunnen we helpen?"}</h1>
          <p className="mt-2 text-base text-mute">{isDe ? "Antworten auf die häufigsten Fragen findest du in den FAQ." : "Antwoorden op de meeste vragen vind je in de veelgestelde vragen."}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="space-y-3 p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-semibold text-ink">{isDe ? "E-Mail" : "E-mail"}</h2>
            <p className="text-sm leading-relaxed text-mute">{isDe ? "Schreibe uns an" : "Mail ons op"} <a className="font-semibold text-accent underline" href="mailto:support@postai.app">support@postai.app</a>.</p>
          </Card>
          <Card className="space-y-3 p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-semibold text-ink">{isDe ? "Häufige Fragen" : "Veelgestelde vragen"}</h2>
            <p className="text-sm leading-relaxed text-mute"><Link className="font-semibold text-accent underline" href="/faq">{isDe ? "Zur FAQ" : "Naar de FAQ"}</Link>{isDe ? " für schnelle Antworten." : " voor snelle antwoorden."}</p>
          </Card>
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 bg-brand-50 p-5">
          <div className="flex items-center gap-3 text-sm font-semibold text-accent-deep">
            <ShieldCheck className="size-4" aria-hidden />
            {isDe ? "Datenschutz und AGB" : "Privacy en voorwaarden"}
          </div>
          <Link href="/juridisch" className="guest-button guest-button-primary">{isDe ? "Rechtliches" : "Wettelijke pagina's"}</Link>
        </Card>
      </div>
    </MarketingShell>
  );
}
