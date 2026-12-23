import Link from "next/link";
import { ArrowLeft, HelpCircle, Sparkles } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerT } from "@/i18n/server";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";

const FAQS: Array<{ q: { nl: string; de: string }; a: { nl: string; de: string } }> = [
  {
    q: { nl: "Hoe verstuur ik een brief zonder printer?", de: "Wie versende ich einen Brief ohne Drucker?" },
    a: {
      nl: "Upload je PDF of maak een brief met de AI, controleer de adressen en laat hem printen en in Duitsland overdragen aan Deutsche Post. Je hoeft nergens een account voor te hebben.",
      de: "Lade dein PDF hoch oder erstelle einen Brief mit der KI, prüfe die Adressen und lass ihn in Deutschland an Deutsche Post übergeben. Du brauchst dafür kein Konto.",
    },
  },
  {
    q: { nl: "Kan ik een brief in het Duits én Nederlands versturen?", de: "Kann ich einen Brief auf Deutsch und Niederländisch versenden?" },
    a: {
      nl: "Ja. Kies bij het invullen het juiste land en de juiste taal. Voorbeeldbrieven en formulieren zijn er zowel in het Nederlands als Duits.",
      de: "Ja. Wähle beim Ausfüllen das passende Land und die Sprache. Vorlagen und Formulare gibt es auf Niederländisch und Deutsch.",
    },
  },
  {
    q: { nl: "Hoe weet ik zeker dat het adres klopt?", de: "Wie stelle ich sicher, dass die Adresse stimmt?" },
    a: {
      nl: "Bij een upload halen we de afzender en ontvanger uit het document en vragen we je om die te controleren. Niets wordt verstuurd voordat jij de adressen en alle pagina's hebt goedgekeurd.",
      de: "Beim Hochladen lesen wir Absender und Empfänger aus dem Dokument aus und bitten dich, sie zu prüfen. Es wird nichts versendet, bevor du Adressen und alle Seiten bestätigt hast.",
    },
  },
  {
    q: { nl: "Moet ik een account aanmaken?", de: "Muss ich ein Konto anlegen?" },
    a: {
      nl: "Nee, je kunt direct versturen als gast. Een account is handig als je vaker schrijft, je adresboek en concepten wilt bewaren of je bestellingen terug wilt vinden.",
      de: "Nein, du kannst sofort als Gast versenden. Ein Konto lohnt sich, wenn du öfter schreibst, dein Adressbuch und Entwürfe speichern oder Bestellungen wiederfinden möchtest.",
    },
  },
  {
    q: { nl: "Wat kost het en hoe word ik betaald?", de: "Was kostet es und wie bezahle ich?" },
    a: {
      nl: "Je betaalt per brief, zonder abonnement. De prijs en voorwaarden staan telkens duidelijk bij het afrekenen. Betaling verloopt via Stripe (iDEAL, PayPal, kaart).",
      de: "Du zahlst pro Brief, ohne Abo. Preis und Bedingungen stehen jeweils beim Bezahlen klar da. Die Zahlung läuft über Stripe (iDEAL, PayPal, Karte).",
    },
  },
];

export default async function FaqPage() {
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
          <p className="eyebrow mt-5">FAQ</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">{isDe ? "Häufige Fragen" : "Veelgestelde vragen"}</h1>
          <p className="mt-2 text-base text-mute">{isDe ? "Kurz und ehrlich, ohne Fachbegriffe." : "Kort en eerlijk, zonder moeilijke woorden."}</p>
        </div>
        <div className="space-y-3">
          {FAQS.map((item, index) => (
            <Card key={index} className="space-y-2 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-accent-deep">
                  <HelpCircle className="size-4" aria-hidden />
                </span>
                <h2 className="text-base font-semibold text-ink">{item.q[isDe ? "de" : "nl"]}</h2>
              </div>
              <p className="pl-11 text-sm leading-relaxed text-mute">{item.a[isDe ? "de" : "nl"]}</p>
            </Card>
          ))}
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 bg-brand-50 p-5">
          <div className="flex items-center gap-3 text-sm font-semibold text-accent-deep">
            <Sparkles className="size-4" aria-hidden />
            {isDe ? "Du findest keine Antwort?" : "Staat je vraag er niet bij?"}
          </div>
          <Link href="/support" className="guest-button guest-button-primary">{isDe ? "Support kontaktieren" : "Naar support"}</Link>
        </Card>
      </div>
    </MarketingShell>
  );
}
