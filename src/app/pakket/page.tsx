import { MarketingShell } from "@/components/layout/marketing-shell";
import { ParcelTracker } from "@/components/tracking/parcel-tracker";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Track & Trace | CollaBrains PostAI",
  description: "Volg aangetekende post bij Deutsche Post / DHL of PostNL.",
};

export default async function ParcelPage() {
  const user = await getCurrentUser();
  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <section className="wrap py-10 sm:py-14">
        <div className="mx-auto max-w-2xl text-center">
          <span className="eyebrow">Track &amp; Trace</span>
          <h1 className="mt-3 text-balance text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
            Zending volgen / Sendung verfolgen
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-mute sm:text-base">
            Open direct de officiële trackingpagina van Deutsche Post / DHL of PostNL. /
            Öffne direkt die offizielle Sendungsverfolgung von Deutsche Post / DHL oder PostNL.
          </p>
        </div>
        <div className="mt-8">
          <ParcelTracker />
        </div>
      </section>
    </MarketingShell>
  );
}
