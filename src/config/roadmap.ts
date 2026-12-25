/**
 * Single source of truth for MVP rollout status & "Binnenkort" badges.
 *
 * Flipping a feature from "binnenkort" to "live" here immediately updates
 * navigation badges, checkout disclosures, and `/roadmap` without changing UI code.
 */

export type FeatureStatus = "live" | "binnenkort" | "gepland";

export type RoadmapFeatureId =
  | "pdf_upload_de"
  | "pickup_de_domestic"
  | "rdw_vehicle"
  | "portal"
  | "ai_letter"
  | "intl_shipping"
  | "sepa"
  | "klarna"
  | "web_studio";

export interface RoadmapFeature {
  id: RoadmapFeatureId;
  status: FeatureStatus;
  href: string | null;
  label: { de: string; nl: string; en: string };
  description: { de: string; nl: string; en: string };
}

export const ROADMAP_FEATURES: Record<RoadmapFeatureId, RoadmapFeature> = {
  pdf_upload_de: {
    id: "pdf_upload_de",
    status: "live",
    href: "/bestellen",
    label: {
      de: "PDF hochladen & nach DE versenden",
      nl: "PDF uploaden & naar DE versturen",
      en: "Upload PDF & send to Germany",
    },
    description: {
      de: "Fertiges PDF prüfen (DIN 5008 + Falzmarken), frankieren und lokal in Deutschland versenden.",
      nl: "Controleer je PDF (DIN 5008 + vouwlijnen), frankeer en verstuur lokaal in Duitsland.",
      en: "Review your PDF (DIN 5008 + fold marks), stamp and dispatch domestically inside Germany.",
    },
  },
  pickup_de_domestic: {
    id: "pickup_de_domestic",
    status: "live",
    href: "/bestellen",
    label: {
      de: "Tägliche Abholung in Deutschland",
      nl: "Dagelijkse ophaling in Duitsland",
      en: "Daily pickup in Germany",
    },
    description: {
      de: "Briefe werden in Deutschland abgeholt und per Deutsche Post / DHL im Inland zugestellt.",
      nl: "Brieven worden lokaal in Duitsland opgehaald en binnenlands via Deutsche Post / DHL bezorgd.",
      en: "Letters are picked up in Germany and delivered domestically via Deutsche Post / DHL.",
    },
  },
  rdw_vehicle: {
    id: "rdw_vehicle",
    status: "live",
    href: "/voertuigen",
    label: {
      de: "RDW-Fahrzeugmodul & APK-Erinnerungen",
      nl: "RDW-voertuigmodule & APK-herinneringen",
      en: "RDW vehicle module & APK reminders",
    },
    description: {
      de: "Kennzeichen abfragen, Fahrzeugdaten speichern und APK-Erinnerungen in der Agenda anlegen.",
      nl: "Kenteken opzoeken, voertuiggegevens opslaan en APK-herinneringen in je agenda zetten.",
      en: "Look up licence plates, save vehicle details and schedule APK reminders in your agenda.",
    },
  },
  portal: {
    id: "portal",
    status: "live",
    href: "/portal",
    label: {
      de: "Kundenportal & Braini-Hilfe",
      nl: "Klantportaal & Braini-hulp",
      en: "Customer portal & Braini help",
    },
    description: {
      de: "Dokumente, Nachrichten, Vorgänge und deterministische Hilfe ohne Halluzinationen.",
      nl: "Documenten, berichten, dossiers en deterministische hulp zonder hallucinaties.",
      en: "Documents, messages, cases and deterministic help without hallucinations.",
    },
  },
  ai_letter: {
    id: "ai_letter",
    status: "binnenkort",
    href: "/roadmap#ai_letter",
    label: {
      de: "KI-Briefassistent",
      nl: "AI-brief opstellen",
      en: "AI letter assistant",
    },
    description: {
      de: "Strukturierte Entwürfe für Finanzamt, Kündigungen und Ämter — schrittweise Freischaltung.",
      nl: "Gestructureerde concepten voor Finanzamt, opzeggingen en instanties — stapsgewijze uitrol.",
      en: "Structured drafts for authorities and cancellations — rolling out progressively.",
    },
  },
  intl_shipping: {
    id: "intl_shipping",
    status: "binnenkort",
    href: "/roadmap#intl_shipping",
    label: {
      de: "Versand in weitere Länder (EU / NL)",
      nl: "Verzending naar andere landen (EU / NL)",
      en: "Shipping to other countries (EU / NL)",
    },
    description: {
      de: "Aktuell versenden wir ausschließlich innerhalb Deutschlands (DE→DE und NL→DE).",
      nl: "Op dit moment versturen wij uitsluitend naar Duitsland (DE→DE en NL→DE).",
      en: "Currently we ship exclusively to destinations inside Germany (DE→DE and NL→DE).",
    },
  },
  sepa: {
    id: "sepa",
    status: "binnenkort",
    href: "/roadmap#sepa",
    label: {
      de: "SEPA-Lastschrift",
      nl: "SEPA-incasso",
      en: "SEPA Direct Debit",
    },
    description: {
      de: "Wird erst angezeigt und aktiviert, sobald die Zahlungsart in Stripe live geschaltet ist.",
      nl: "Wordt pas getoond en geactiveerd zodra de betaalmethode in Stripe live staat.",
      en: "Displayed and enabled only after live activation in Stripe.",
    },
  },
  klarna: {
    id: "klarna",
    status: "gepland",
    href: "/roadmap#klarna",
    label: {
      de: "Klarna",
      nl: "Klarna",
      en: "Klarna",
    },
    description: {
      de: "Geplant für eine spätere Ausbaustufe nach Live-Freigabe durch Stripe.",
      nl: "Gepland voor een latere fase na live-activatie via Stripe.",
      en: "Planned for a future release after live approval via Stripe.",
    },
  },
  web_studio: {
    id: "web_studio",
    status: "binnenkort",
    href: "/roadmap#web_studio",
    label: {
      de: "CollaBrains Web Studio",
      nl: "CollaBrains Web Studio",
      en: "CollaBrains Web Studio",
    },
    description: {
      de: "Zentrale Website- und Markenverwaltung innerhalb der CollaBrains Suite.",
      nl: "Centraal website- en merkbeheer binnen de CollaBrains Suite.",
      en: "Central website and brand management within the CollaBrains Suite.",
    },
  },
};

export const ROADMAP_LIST = Object.values(ROADMAP_FEATURES);

export function isFeatureLive(id: RoadmapFeatureId): boolean {
  return ROADMAP_FEATURES[id].status === "live";
}
