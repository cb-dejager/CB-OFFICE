import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerLocale } from "@/i18n/server";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { RoadmapBadge } from "@/components/ui/roadmap-badge";
import { ROADMAP_LIST } from "@/config/roadmap";

export const dynamic = "force-dynamic";
export const metadata = { title: "Roadmap | CollaBrains PostAI" };

export default async function RoadmapPage() {
  const [user, locale] = await Promise.all([getCurrentUser(), getServerLocale()]);
  const isDe = locale === "de";

  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:py-16">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {isDe ? "Zurück zur Startseite" : "Terug naar home"}
        </Link>
        <div>
          <p className="eyebrow">Roadmap</p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
            {isDe ? "Was heute live ist – und was als Nächstes kommt" : "Wat vandaag live is — en wat eraan komt"}
          </h1>
          <p className="mt-2 max-w-2xl text-base text-mute">
            {isDe
              ? "Wir starten bewusst fokussiert mit PDF-Upload und Versand innerhalb Deutschlands. Weitere Bausteine schalten wir Schritt für Schritt frei."
              : "We starten bewust gefocust met PDF uploaden en verzenden binnen Duitsland. Verdere onderdelen schakelen we stap voor stap vrij."}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {ROADMAP_LIST.map((item) => (
            <section
              key={item.id}
              id={item.id}
              className="cb-card scroll-mt-24 flex flex-col justify-between gap-3 p-5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-semibold text-ink">{isDe ? item.label.de : item.label.nl}</h2>
                  <RoadmapBadge status={item.status} locale={isDe ? "de" : "nl"} />
                </div>
                <p className="text-sm leading-relaxed text-mute">{isDe ? item.description.de : item.description.nl}</p>
              </div>
              {item.status === "live" && item.href && (
                <Link
                  href={item.href}
                  className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                >
                  {isDe ? "Jetzt öffnen" : "Nu openen"}
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              )}
            </section>
          ))}
        </div>
      </div>
    </MarketingShell>
  );
}
