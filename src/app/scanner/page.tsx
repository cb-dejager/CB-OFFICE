import { MarketingShell } from "@/components/layout/marketing-shell";
import { DocumentScanner } from "@/components/scanner/document-scanner";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Documentscanner | CollaBrains PostAI",
  description: "Scan tot 10 pagina's lokaal in je browser en maak direct één A4-PDF.",
};

export default async function ScannerPage() {
  const user = await getCurrentUser();
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <section className="wrap py-10 sm:py-14">
        <div className="mx-auto max-w-4xl space-y-6">
          <header>
            <span className="eyebrow">PostAI · Scanner</span>
            <h1 className="mt-3 text-balance text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
              Documentscanner / Dokumentenscanner
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute sm:text-base">
              Maak van meerdere pagina&apos;s één PDF — lokaal in je browser, zonder onnodige upload. /
              Erstelle aus mehreren Seiten eine PDF — lokal in deinem Browser.
            </p>
          </header>
          <DocumentScanner />
        </div>
      </section>
    </MarketingShell>
  );
}
