import Link from "next/link";
import { getServerLocale } from "@/i18n/server";
import { GeneratorTabs } from "@/components/generator/generator-tabs";

export default async function GeneratorPage({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string; profileId?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);
  return <>
    <div className="mb-6 rounded-2xl border border-line bg-white p-5">
      <p className="text-sm font-semibold text-ink">{locale === "de" ? "Eigenen Brief hochladen – Vorschau" : "Eigen brief uploaden – voorbeeld"}</p>
      <p className="mt-1 text-sm text-mute">{locale === "de" ? "Die neue Funktion wird noch entwickelt. Hier können Sie bereits die Erkennung testen; eine Bestellung ist noch nicht möglich." : "De nieuwe functie is nog in ontwikkeling. Je kunt de herkenning alvast bekijken; bestellen is nog niet mogelijk."}</p>
      <Link href="/brief-upload" className="mt-3 inline-block text-sm font-semibold text-accent underline">{locale === "de" ? "PDF-Vorschau öffnen" : "PDF-voorbeeld openen"}</Link>
    </div>
    <GeneratorTabs initialContactId={params.contact} initialProfileId={params.profileId} />
  </>;
}
