"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, BookOpenText, CheckCircle2, Eye, FilePlus2, Search, ShieldCheck } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, CountryBadge, Input, PageHeader } from "@/components/ui";
import { CountryFlag } from "@/components/ui/flags";
import { DinA4PreviewModal } from "@/components/letters/din-a4-preview";
import { SenderSelect } from "@/components/profiles/sender-select";
import { useLetterLink } from "@/hooks/use-letter-link";
import { useSenderProfiles } from "@/hooks/use-sender-profiles";
import { api, describeError } from "@/lib/api-client";
import { formatLetterDate, slugify } from "@/lib/format";
import {
  LETTER_TEMPLATES,
  fillTemplate,
  type LetterTemplate,
  type TemplateCategory,
} from "@/lib/letters/templates";
import type { Country, LetterDto } from "@/lib/types";

const CATEGORY_LABEL: Record<TemplateCategory, MessageKey> = {
  tax: "tpl.cat.tax",
  cancel: "tpl.cat.cancel",
  benefits: "tpl.cat.benefits",
  pension: "tpl.cat.pension",
  traffic: "tpl.cat.traffic",
  crossborder: "tpl.cat.crossborder",
  legal: "tpl.cat.legal",
};

export function TemplatesLibrary({ initialProfileId }: { initialProfileId?: string }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const senders = useSenderProfiles(initialProfileId);
  const letterLink = useLetterLink(senders.selectedKey);

  const [query, setQuery] = useState("");
  const [flowStep, setFlowStep] = useState<"country" | "category" | "results">("country");
  const [country, setCountry] = useState<"all" | Country | null>(null);
  const [category, setCategory] = useState<TemplateCategory | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<LetterTemplate | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  const today = formatLetterDate();
  const reducedMotion = useReducedMotion();
  const availableCategories = useMemo(() => Array.from(new Set(
    LETTER_TEMPLATES.filter((template) => !country || country === "all" || template.country === country).map((template) => template.category),
  )), [country]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return LETTER_TEMPLATES.filter((template) => {
      if (country && country !== "all" && template.country !== country) return false;
      if (category && template.category !== category) return false;
      if (!needle) return true;
      return [
        template.name.nl,
        template.name.de,
        template.description.nl,
        template.description.de,
        template.subject,
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [query, country, category]);

  async function applyTemplate(template: LetterTemplate) {
    setCreatingId(template.id);
    try {
      const filled = fillTemplate(template, senders.activeProfile, today);
      const created = await api<LetterDto>("/api/letters", {
        method: "POST",
        json: {
          ...filled,
          senderProfileId: senders.profileId,
          title: template.name[locale],
          sourceKind: "none",
          status: "draft",
        },
      });
      toast.success(t("tpl.created"));
      router.push(letterLink(`/brieven/${created.id}`));
    } catch (error) {
      toast.error(describeError(error, t));
      setCreatingId(null);
    }
  }

  async function createBlank() {
    setCreatingId("blank");
    try {
      const created = await api<LetterDto>("/api/letters", {
        method: "POST",
        json: {
          title: t("letters.blankTitle"),
          senderProfileId: senders.profileId,
          body: `${t("letters.blankBody")}${senders.activeProfile.fullName || ""}`,
          sourceKind: "none",
          status: "draft",
        },
      });
      router.push(letterLink(`/brieven/${created.id}`));
    } catch (error) {
      toast.error(describeError(error, t));
      setCreatingId(null);
    }
  }

  const previewLetter = previewTemplate
    ? {
        sender: senders.sender,
        content: fillTemplate(previewTemplate, senders.activeProfile, today),
        date: today,
      }
    : null;

  if (flowStep !== "results") return <TemplateChooser
    step={flowStep}
    country={country}
    categories={availableCategories}
    categoryLabel={CATEGORY_LABEL}
    reducedMotion={Boolean(reducedMotion)}
    onCountry={(selected) => { setCountry(selected); setCategory(null); setFlowStep("category"); }}
    onCategory={(selected) => { setCategory(selected); setFlowStep("results"); }}
    onBack={() => setFlowStep("country")}
  />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="DIN 5008"
        title={t("tpl.title")}
        description={t("tpl.subtitle")}
        actions={
          <Button
            variant="outline"
            loading={creatingId === "blank"}
            disabled={!senders.ready || (creatingId !== null && creatingId !== "blank")}
            onClick={createBlank}
            icon={<FilePlus2 className="h-4 w-4" aria-hidden="true" />}
          >
            {t("letters.newBlank")}
          </Button>
        }
      />

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFlowStep("country")}>
            {t("tpl.changeCountry")}: {country === "all" ? t("tpl.countryBoth") : t(country === "NL" ? "common.country.NL" : "common.country.DE")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setFlowStep("category")}>
            {t("tpl.changeCategory")}: {category ? t(CATEGORY_LABEL[category]) : t("common.all")}
          </Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2 md:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              className="pl-10"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("tpl.searchPlaceholder")}
              aria-label={t("common.search")}
            />
          </div>
          <SenderSelect
            options={senders.options}
            value={senders.selectedKey}
            onChange={senders.setSelectedKey}
          />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <BookOpenText className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm text-slate-500">{t("common.noResults")}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((template) => (
            <Card key={template.id} className="flex min-w-0 flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CountryBadge country={template.country} />
                  <Badge tone="neutral">{t(CATEGORY_LABEL[template.category])}</Badge>
                </div>
                {template.recommendedRegistered ? (
                  <Badge tone="accent">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {t("tpl.registeredTip")}
                  </Badge>
                ) : null}
              </div>

              <h2 className="mt-4 text-base font-semibold text-slate-950">{template.name[locale]}</h2>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{template.description[locale]}</p>

              <p className="mt-4 truncate rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                {template.defaultRecipient.name} · {template.subject}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  loading={creatingId === template.id}
                  disabled={!senders.ready || (creatingId !== null && creatingId !== template.id)}
                  onClick={() => applyTemplate(template)}
                >
                  {t("tpl.use")}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!senders.ready}
                  onClick={() => setPreviewTemplate(template)}
                  icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t("common.preview")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <DinA4PreviewModal
        open={previewTemplate !== null}
        onClose={() => setPreviewTemplate(null)}
        title={previewTemplate ? previewTemplate.name[locale] : ""}
        letter={previewLetter}
        fileName={`sjabloon-${slugify(previewTemplate?.id ?? "brief")}.pdf`}
      />
    </div>
  );
}

type TemplateChooserProps = {
  step: "country" | "category";
  country: "all" | Country | null;
  categories: TemplateCategory[];
  categoryLabel: Record<TemplateCategory, MessageKey>;
  reducedMotion: boolean;
  onCountry: (country: "all" | Country) => void;
  onCategory: (category: TemplateCategory | null) => void;
  onBack: () => void;
};

function TemplateChooser({
  step,
  country,
  categories,
  categoryLabel,
  reducedMotion,
  onCountry,
  onCategory,
  onBack,
}: TemplateChooserProps) {
  const { t } = useI18n();
  const selectedCountry = country ?? "all";
  const countryChoices: Array<{
    value: "NL" | "DE" | "all";
    label: string;
    description: string;
  }> = [
    { value: "NL", label: t("common.country.NL"), description: t("tpl.countryNLText") },
    { value: "DE", label: t("common.country.DE"), description: t("tpl.countryDEText") },
    { value: "all", label: t("tpl.countryBoth"), description: t("tpl.countryBothText") },
  ];
  const templateCount = (selectedCategory: TemplateCategory | null) => LETTER_TEMPLATES.filter((template) =>
    (selectedCountry === "all" || template.country === selectedCountry)
    && (!selectedCategory || template.category === selectedCategory),
  ).length;
  const stepNumber = step === "country" ? 1 : 2;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        {step === "category" ? (
          <Button variant="ghost" size="sm" onClick={onBack} icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}>
            {t("common.back")}
          </Button>
        ) : <span />}
        <span className="text-xs font-semibold text-mute">{t("tpl.stepIndicator", { step: stepNumber })}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={stepNumber} aria-label={t(step === "country" ? "tpl.stepCountry" : "tpl.stepCategory")}>
        <motion.div
          className="h-full rounded-full bg-accent"
          initial={false}
          animate={{ width: step === "country" ? "50%" : "100%" }}
          transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.section
          key={step}
          aria-labelledby="template-chooser-title"
          initial={reducedMotion ? false : { opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: reducedMotion ? 0 : -12 }}
          transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
        >
          <Card className="overflow-hidden p-5 sm:p-8">
            <p className="eyebrow">{t("tpl.title")}</p>
            <h1 id="template-chooser-title" className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {t(step === "country" ? "tpl.chooseCountryTitle" : "tpl.chooseCategoryTitle")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">
              {t(step === "country" ? "tpl.chooseCountryText" : "tpl.chooseCategoryText")}
            </p>

            {step === "country" ? (
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {countryChoices.map((choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    aria-pressed={country === choice.value}
                    onClick={() => onCountry(choice.value)}
                    className={`group flex min-h-32 w-full flex-col rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${
                      country === choice.value
                        ? "border-accent bg-accent-soft shadow-[0_0_0_2px_#6f42ec1a]"
                        : "border-line bg-white hover:border-accent/60 hover:bg-paper"
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-3">
                      <span className="flex items-center gap-3 text-base font-semibold text-ink">
                        {choice.value === "all" ? (
                          <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                            <CountryFlag country="NL" size="md" />
                            <CountryFlag country="DE" size="md" />
                          </span>
                        ) : <CountryFlag country={choice.value} size="md" />}
                        {choice.label}
                      </span>
                      {country === choice.value ? <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" /> : <ArrowRight className="h-4 w-4 shrink-0 text-mute transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />}
                    </span>
                    <span className="mt-3 text-sm leading-relaxed text-mute">{choice.description}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onCategory(null)}
                  className="group flex min-h-28 w-full items-center justify-between gap-4 rounded-2xl border border-dashed border-accent/50 bg-accent-soft/50 p-4 text-left transition hover:border-accent hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 sm:col-span-2"
                >
                  <span>
                    <span className="block text-base font-semibold text-ink">{t("tpl.allCategories")}</span>
                    <span className="mt-1 block text-sm text-mute">{t("tpl.allCategoriesText")}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="text-xs font-semibold text-mute">{t("tpl.templatesCount", { count: templateCount(null) })}</span>
                    <ArrowRight className="h-4 w-4 text-accent" aria-hidden="true" />
                  </span>
                </button>
                {categories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => onCategory(category)}
                    className="group flex min-h-28 w-full items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4 text-left transition hover:border-accent/60 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  >
                    <span className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-canvas text-ink-2 transition group-hover:bg-accent-soft group-hover:text-accent">
                        <BookOpenText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink">{t(categoryLabel[category])}</span>
                        <span className="mt-1 block text-xs text-mute">{t("tpl.templatesCount", { count: templateCount(category) })}</span>
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-mute transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </Card>
        </motion.section>
      </AnimatePresence>
    </div>
  );
}
