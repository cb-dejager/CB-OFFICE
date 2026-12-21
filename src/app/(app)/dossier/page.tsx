import Link from "next/link";
import { ArrowRight, Building2, CircleHelp, ShieldCheck, UserRound, Users } from "lucide-react";
import { getServerLocale } from "@/i18n/server";

/** A directory to the existing features, not a duplicate source of profile data. */
export default async function DossierPage() {
  const de = (await getServerLocale()) === "de";
  const entries = [
    { href: "/profiel", icon: UserRound, title: de ? "Mein Profil" : "Mijn profiel", desc: de ? "Persönliche Daten und Unterschrift" : "Persoonlijke gegevens en handtekening" },
    { href: "/contacten", icon: Users, title: de ? "Kontakte" : "Contacten", desc: de ? "Gespeicherte Empfänger verwalten" : "Opgeslagen ontvangers beheren" },
    { href: "/clienten", icon: Building2, title: de ? "Mandantenprofile" : "Cliëntprofielen", desc: de ? "Profile für andere Personen oder Unternehmen" : "Profielen voor andere personen of bedrijven" },
    { href: "/admin", icon: ShieldCheck, title: "Admin", desc: de ? "Geschützter Verwaltungsbereich" : "Beveiligde beheeromgeving" },
    { href: "/probleem-melden", icon: CircleHelp, title: de ? "Hilfe & Rückmeldung" : "Hulp & feedback", desc: de ? "Ein Problem melden" : "Een probleem melden" },
  ];
  return <section className="mx-auto max-w-3xl space-y-7">
    <div><p className="eyebrow">POSTAI</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink">{de ? "Ihr Profil" : "Jouw dossier"}</h1><p className="mt-2 text-sm leading-6 text-mute">{de ? "Alles für Ihre Korrespondenz an einem Ort." : "Alles voor je correspondentie op één plek."}</p></div>
    <div className="grid gap-3 sm:grid-cols-2">{entries.map(({ href, title, desc, icon: Icon }) => <Link key={href} href={href} className="group flex items-center gap-4 rounded-[1.4rem] border border-line bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-accent"><Icon size={21} aria-hidden /></span>
      <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{title}</span><span className="mt-1 block text-sm leading-5 text-mute">{desc}</span></span><ArrowRight className="size-4 text-faint group-hover:text-accent" aria-hidden />
    </Link>)}</div>
  </section>;
}
