import { getCurrentUser } from "@/lib/auth/session";
import { getServerT } from "@/i18n/server";
import { COMPANY_LEGAL } from "@/config/company";
import { SHIPPING_PRICES_CENTS } from "@/lib/pricing";
import { MarketingShell } from "@/components/layout/marketing-shell";
import { LandingPage } from "@/components/landing/landing-page";

export default async function HomePage() {
  const [user, { t, locale }] = await Promise.all([getCurrentUser(), getServerT()]);
  const faqPairs = [
    ["home.faqQ1", "home.faqA1"],
    ["home.faqQ2", "home.faqA2"],
    ["home.faqQ3", "home.faqA3"],
    ["home.faqQ4", "home.faqA4"],
    ["home.faqQ5", "home.faqA5"],
    ["home.faqQ6", "home.faqA6"],
  ] as const;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        name: COMPANY_LEGAL.brandName,
        url: COMPANY_LEGAL.domain,
        serviceType: locale === "de" ? "Online-Druck- und Briefversandservice" : "Online print- en briefverzendservice",
        areaServed: { "@type": "Country", name: "DE" },
        provider: {
          "@type": "Organization",
          name: COMPANY_LEGAL.brandName,
          url: COMPANY_LEGAL.domain,
          email: COMPANY_LEGAL.supportEmail,
        },
        offers: {
          "@type": "Offer",
          price: (SHIPPING_PRICES_CENTS.standard / 100).toFixed(2),
          priceCurrency: "EUR",
          availability: "https://schema.org/InStock",
          url: `${COMPANY_LEGAL.domain}/bestellen`,
        },
      },
      {
        "@type": "FAQPage",
        mainEntity: faqPairs.map(([q, a]) => ({
          "@type": "Question",
          name: t(q),
          acceptedAnswer: {
            "@type": "Answer",
            text: t(a),
          },
        })),
      },
    ],
  };

  return (
    <MarketingShell isLoggedIn={Boolean(user)}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <LandingPage />
    </MarketingShell>
  );
}
