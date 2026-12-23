import Link from "next/link";
import { ArrowRight, BookUser, CalendarDays, CircleHelp, UserRound, Users } from "lucide-react";
import { AccountLogout } from "@/components/profile/account-logout";
import { PageHeader } from "@/components/ui";
import { getServerLocale } from "@/i18n/server";

/** A directory to the existing features, not a duplicate source of profile data. */
export default async function DossierPage() {
  const de = (await getServerLocale()) === "de";
  const entries = [
    { href: "/profiel", icon: UserRound, title: de ? "Meine Daten" : "Mijn gegevens", desc: de ? "Name, Adresse, Unterschrift und Anmeldung" : "Naam, adres, handtekening en inloggen" },
    { href: "/contacten", icon: BookUser, title: de ? "Adressbuch" : "Adresboek", desc: de ? "Adressen, an die Sie öfter schreiben" : "Adressen waar je vaker naartoe schrijft" },
    { href: "/clienten", icon: Users, title: de ? "Absender" : "Afzenders", desc: de ? "Für andere oder Ihr Unternehmen schreiben" : "Schrijven namens iemand anders of je bedrijf" },
    { href: "/agenda", icon: CalendarDays, title: de ? "Fristen" : "Termijnen", desc: de ? "Wann Sie antworten oder handeln müssen" : "Wanneer je moet reageren of iets moet doen" },
    { href: "/probleem-melden", icon: CircleHelp, title: de ? "Hilfe" : "Hulp", desc: de ? "Eine Frage stellen oder ein Problem melden" : "Stel een vraag of meld een probleem" },
  ];
  return (
    <section className="space-y-6">
      <PageHeader title="Account" description={de ? "Ihre Daten, Adressen und Einstellungen." : "Je gegevens, adressen en instellingen."} actions={<AccountLogout />} />
      <div className="grid gap-3 sm:grid-cols-2">
        {entries.map(({ href, title, desc, icon: Icon }) => (
          <Link key={href} href={href} className="group flex items-center gap-4 rounded-[1.4rem] border border-line bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-accent"><Icon size={21} aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{title}</span><span className="mt-1 block text-sm leading-5 text-mute">{desc}</span></span>
            <ArrowRight className="size-4 text-faint group-hover:text-accent" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}
