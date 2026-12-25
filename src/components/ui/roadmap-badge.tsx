import { ROADMAP_FEATURES, type FeatureStatus, type RoadmapFeatureId } from "@/config/roadmap";

const LABELS: Record<FeatureStatus, { de: string; nl: string; en: string }> = {
  live: { de: "Live", nl: "Live", en: "Live" },
  binnenkort: { de: "Bald", nl: "Binnenkort", en: "Soon" },
  gepland: { de: "Geplant", nl: "Gepland", en: "Planned" },
};

const STYLES: Record<FeatureStatus, string> = {
  live: "border-emerald-200 bg-emerald-50 text-emerald-800",
  binnenkort: "border-brand-200 bg-brand-50 text-brand-700",
  gepland: "border-line-strong bg-paper text-mute",
};

/** Consistent, calm roadmap status badge driven by `src/config/roadmap.ts`. */
export function RoadmapBadge({
  feature,
  status: explicitStatus,
  locale = "de",
  className = "",
}: {
  feature?: RoadmapFeatureId;
  status?: FeatureStatus;
  locale?: "de" | "nl" | "en";
  className?: string;
}) {
  const status: FeatureStatus = explicitStatus ?? (feature ? ROADMAP_FEATURES[feature].status : "binnenkort");
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${STYLES[status]} ${className}`}
    >
      {LABELS[status][locale]}
    </span>
  );
}
