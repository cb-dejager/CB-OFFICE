"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  Camera,
  Check,
  Eye,
  FileUp,
  Globe2,
  MapPin,
  PackageCheck,
  Printer,
  ScanLine,
  Send,
  ShieldCheck,
  Truck,
  UserRound,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { BrandMark } from "@/components/layout/marketing-shell";
import { DinA4PreviewModal } from "@/components/letters/din-a4-preview";
import { formatLetterDate } from "@/lib/format";
import { formatMoney, SHIPPING_PRICES_CENTS } from "@/lib/pricing";
import { profileToSender, SAMPLE_PROFILE } from "@/lib/profile/repository";
import { PriceCalculator } from "./price-calculator";
import { CinematicGlobe } from "./cinematic-globe";
import { Reveal } from "./reveal";
import { WhyCheaperCard } from "@/components/postal/why-cheaper-card";
import { PickupNotice } from "@/components/postal/pickup-notice";
import { RoadmapBadge } from "@/components/ui/roadmap-badge";

const benefits = ["home.benefit1", "home.benefit2", "home.benefit3"] as const;

const trustItems = [
  { icon: Printer, title: "home.trust1Title", text: "home.trust1Text" },
  { icon: ScanLine, title: "home.trust2Title", text: "home.trust2Text" },
  { icon: Truck, title: "home.trust3Title", text: "home.trust3Text" },
  { icon: PackageCheck, title: "home.trust4Title", text: "home.trust4Text" },
] as const;

const steps = [
  { icon: FileUp, title: "home.step1Title", text: "home.step1Text" },
  { icon: Camera, title: "home.step2Title", text: "home.step2Text" },
  { icon: Send, title: "home.step3Title", text: "home.step3Text" },
] as const;

const postPoints = ["home.postPoint1", "home.postPoint2", "home.postPoint3", "home.postPoint4"] as const;

const experiences = [
  { icon: UserRound, title: "home.exp1Title", tag: "home.exp1Tag", text: "home.exp1Text" },
  { icon: CalendarCheck2, title: "home.exp2Title", tag: "home.exp2Tag", text: "home.exp2Text" },
  { icon: Globe2, title: "home.exp3Title", tag: "home.exp3Tag", text: "home.exp3Text" },
] as const;

const faqs = [
  { q: "home.faqQ1", a: "home.faqA1" },
  { q: "home.faqQ2", a: "home.faqA2" },
  { q: "home.faqQ3", a: "home.faqA3" },
  { q: "home.faqQ4", a: "home.faqA4" },
  { q: "home.faqQ5", a: "home.faqA5" },
  { q: "home.faqQ6", a: "home.faqA6" },
] as const;

export function LandingPage() {
  const { t, locale } = useI18n();
  const isDe = locale === "de";
  const [previewOpen, setPreviewOpen] = useState(false);

  const sampleLetter = previewOpen
    ? {
        sender: profileToSender(SAMPLE_PROFILE),
        content: {
          recipientName: t("landing.previewTo"),
          recipientLine1: isDe ? "Lothringerstraße 44" : "Postbus 2523",
          recipientLine2: isDe ? "52070 Aachen" : "6401 GB Heerlen",
          reference: "2026-0421",
          subject: t("landing.previewSubject"),
          body: t("landing.previewBody"),
          summary: "",
        },
        date: formatLetterDate(),
      }
    : null;

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="wrap pb-10 pt-8 sm:pb-16 sm:pt-12" aria-labelledby="hero-title">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <span className="eyebrow">
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand-600" aria-hidden="true" />
              {t("home.eyebrow")} · {isDe ? "Ab" : "Vanaf"}{" "}
              {formatMoney(SHIPPING_PRICES_CENTS.standard, locale)}
            </span>
            <Link
              href="/#prijzen"
              className="mt-3 inline-flex w-fit items-center gap-2 rounded-full border border-brand-200/80 bg-brand-50/75 px-3 py-1 text-[11.5px] font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50"
            >
              <span>
                {isDe ? "Neujahr 2027 · 10 % auf deinen ersten Brief mit" : "Nieuwjaar 2027 · 10% korting met"}
              </span>
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wide text-ink ring-1 ring-brand-200/70">
                NIEUWJAAR2027
              </code>
            </Link>
            <h1 id="hero-title" className="mt-5 text-balance text-[clamp(2.1rem,5vw,3.4rem)] font-bold leading-[1.06] tracking-[-0.04em] text-ink">
              {t("home.heroTitle1")}
              <br />
              {t("home.heroTitle2")}
              <br />
              <span className="text-brand-600">{t("home.heroTitle3")}</span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-mute sm:text-lg">{t("home.heroText")}</p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/start"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-semibold text-white shadow-[0_14px_30px_-14px_#6f42ecc0] transition hover:-translate-y-px hover:bg-brand-700"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {t("home.ctaStart")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-6 text-sm font-semibold text-ink transition hover:border-ink"
              >
                <Eye className="h-4 w-4 text-brand-600" aria-hidden="true" />
                {isDe ? "Echten Probedruck ansehen" : "Bekijk echte drukproef"}
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-faint">
                {isDe ? "Beliebt:" : "Populair:"}
              </span>
              {[
                isDe ? "Kündigung" : "Opzegging",
                "Finanzamt",
                isDe ? "Bewerbung" : "Sollicitatie",
              ].map((chip) => (
                <Link
                  key={chip}
                  href="/sjablonen"
                  className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-ink-2 transition hover:border-brand-400 hover:text-brand-700"
                >
                  {chip}
                </Link>
              ))}
            </div>

            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-sm font-medium text-ink-2">
              {benefits.map((key) => (
                <li key={key} className="flex items-center gap-2">
                  <BadgeCheck className="h-[18px] w-[18px] text-brand-600" aria-hidden="true" />
                  {t(key)}
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-wrap items-center gap-4 border-t border-line pt-5">
              <span className="text-xs font-semibold uppercase tracking-wide text-faint">{t("home.carrierVia")}</span>
              {/* eslint-disable @next/next/no-img-element */}
              <img src="/logos/deutsche-post.svg" alt="Deutsche Post" className="h-6 w-auto opacity-80" />
              <img src="/logos/postnl.svg" alt="PostNL" className="h-6 w-auto opacity-80" />
              {/* eslint-enable @next/next/no-img-element */}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="globe-stage globe-stage--hero">
              <div className="globe-stage__glow" aria-hidden="true" />
              <CinematicGlobe variant="landing" />
              <div className="globe-stage__caption flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-bold text-[#e5dcff]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("globe.liveBadge")}
                  </span>
                  <p className="mt-1.5 truncate text-base font-bold tracking-[-0.02em] text-white sm:text-lg">
                    {t("home.heroPhotoTitle")}
                  </p>
                  <p className="truncate text-[12px] text-white/75 sm:text-[13px]">
                    {t("home.heroPhotoText")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-bold text-ink shadow-sm transition hover:bg-white"
                >
                  <Eye className="size-3.5 text-brand-600" aria-hidden />
                  {isDe ? "Muster" : "Voorbeeld"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <DinA4PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={isDe ? "Beispiel-Probedruck · DIN 5008" : "Voorbeeld-drukproef · DIN 5008"}
        letter={sampleLetter}
        fileName="postai-beispiel-din5008.pdf"
      />

      {/* ── Trust strip ──────────────────────────────────────── */}
      <Reveal className="wrap pb-10 sm:pb-12">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("home.howEyebrow")}>
          {trustItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="cb-card flex items-start gap-3.5 !rounded-[1.2rem] p-5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <strong className="block text-sm font-semibold text-ink">{t(item.title)}</strong>
                  <span className="mt-0.5 block text-[13px] text-mute">{t(item.text)}</span>
                </span>
              </div>
            );
          })}
        </div>
      </Reveal>

      {/* ── Warum günstiger als PostNL? (Kernverhaal) ────────── */}
      <Reveal className="wrap pb-14 sm:pb-20">
        <div className="mx-auto max-w-4xl space-y-3">
          <WhyCheaperCard />
          <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-mute">
            <PickupNotice />
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/voertuigen" className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink">
                {locale === "de" ? "RDW-Fahrzeugmodul & APK" : "RDW-voertuigmodule & APK"}
                <RoadmapBadge feature="rdw_vehicle" locale={locale} />
              </Link>
              <Link href="/roadmap" className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink">
                {locale === "de" ? "KI-Briefassistent" : "AI-brief opstellen"}
                <RoadmapBadge feature="ai_letter" locale={locale} />
              </Link>
            </div>
          </div>
        </div>
      </Reveal>

      {/* ── Hoe het werkt ────────────────────────────────────── */}
      <section id="hoe-het-werkt" className="wrap pb-16 sm:pb-24" aria-labelledby="how-title">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="eyebrow">{t("home.howEyebrow")}</span>
          <h2 id="how-title" className="mt-4 text-balance text-[clamp(1.85rem,3.5vw,2.75rem)] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
            {t("home.howTitle")}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-mute">{t("home.howText")}</p>
        </Reveal>

        <ol className="mt-12 grid gap-6 lg:grid-cols-3">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <Reveal key={step.title} delay={index * 90}>
                <li className="cb-card cb-card-hover relative h-full !rounded-[1.5rem] p-7">
                  <span className="text-[2.6rem] font-bold leading-none tracking-[-0.04em] text-brand-200" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="absolute right-6 top-7 grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold tracking-[-0.015em] text-ink">{t(step.title)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-mute">{t(step.text)}</p>
                </li>
              </Reveal>
            );
          })}
        </ol>

        <Reveal delay={100} className="mt-10 grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="showcase-frame !rounded-[1.6rem] !p-2.5">
              <div className="overflow-hidden rounded-[1.15rem]">
                {/* eslint-disable @next/next/no-img-element */}
                <img src="/images/postbode.jpg" alt={t("home.howPhotoAlt")} className="aspect-[3/2] w-full object-cover" />
                {/* eslint-enable @next/next/no-img-element */}
              </div>
            </div>
            <p className="mt-2.5 text-right text-[11px] text-faint">{t("home.photoCredit2")}</p>
          </div>
          <div className="lg:col-span-7">
            <div className="cb-card cb-card-glow !rounded-[1.5rem] p-7 sm:p-9">
              <span className="eyebrow">{t("home.postEyebrow")}</span>
              <h3 className="mt-4 text-balance text-[clamp(1.5rem,2.7vw,2.1rem)] font-semibold leading-[1.16] tracking-[-0.03em] text-ink">
                {t("home.postTitle")}
              </h3>
              <p className="mt-4 text-[15px] leading-[1.65] text-mute sm:text-base">{t("home.postText")}</p>
              <ul className="mt-6 space-y-3 text-sm font-medium text-ink-2">
                {postPoints.map((key) => (
                  <li key={key} className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint text-mint-deep">
                      <Check className="h-3 w-3 stroke-[2.6]" aria-hidden="true" />
                    </span>
                    {t(key)}
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <Link
                  href="/start"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-graphite px-6 text-sm font-semibold text-white shadow-[0_10px_22px_-12px_#16151a99] transition hover:-translate-y-px hover:bg-[#2b2a32]"
                >
                  {t("home.postCta")}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── Prijzen + calculator ────────────────────────────── */}
      <section id="prijzen" className="wrap pb-16 sm:pb-24" aria-labelledby="price-title">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="eyebrow">{t("home.priceEyebrow")}</span>
          <h2 id="price-title" className="mt-4 text-balance text-[clamp(1.85rem,3.5vw,2.75rem)] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
            {t("home.priceTitle")}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-mute">{t("home.priceText")}</p>
        </Reveal>

        <Reveal delay={90} className="mt-10">
          <PriceCalculator />
        </Reveal>

        <div className="mx-auto mt-8 max-w-3xl overflow-x-auto rounded-[1.4rem] border border-line bg-white">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <caption className="sr-only">
              {isDe ? "Tarifvergleich Standardbrief und Einschreiben" : "Tariefvergelijking standaardbrief en aangetekend"}
            </caption>
            <thead>
              <tr className="border-b border-line bg-paper text-xs font-semibold uppercase tracking-wide text-faint">
                <th className="px-5 py-3.5">{isDe ? "Versandart" : "Verzendwijze"}</th>
                <th className="px-4 py-3.5">{isDe ? "Preis" : "Prijs"}</th>
                <th className="px-4 py-3.5">{isDe ? "Laufzeit*" : "Levertijd*"}</th>
                <th className="px-4 py-3.5">Track &amp; Trace</th>
                <th className="px-4 py-3.5">{isDe ? "Ziel" : "Bestemming"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-ink-2">
              <tr>
                <td className="px-5 py-4 font-semibold text-ink">
                  {isDe ? "Standardbrief (A4, Umschlag inkl.)" : "Standaardbrief (A4, envelop incl.)"}
                </td>
                <td className="px-4 py-4 font-bold text-ink">{formatMoney(SHIPPING_PRICES_CENTS.standard, locale)}</td>
                <td className="px-4 py-4">{isDe ? "ca. 1–3 Werktage" : "ca. 1–3 werkdagen"}</td>
                <td className="px-4 py-4 text-mute">{isDe ? "Nein" : "Nee"}</td>
                <td className="px-4 py-4">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink">DE</span>
                    <span className="text-faint" aria-hidden="true">·</span>
                    <span className="text-mute">NL</span>
                    <RoadmapBadge status="binnenkort" locale={locale} />
                  </span>
                </td>
              </tr>
              <tr>
                <td className="px-5 py-4 font-semibold text-ink">
                  {isDe ? "Einschreiben (Einwurf/Übergabe)" : "Aangetekend (Einschreiben)"}
                </td>
                <td className="px-4 py-4 font-bold text-ink">{formatMoney(SHIPPING_PRICES_CENTS.registered, locale)}</td>
                <td className="px-4 py-4">{isDe ? "ca. 1–3 Werktage" : "ca. 1–3 werkdagen"}</td>
                <td className="px-4 py-4 font-semibold text-mint-deep">{isDe ? "Ja (Sendungsnr.)" : "Ja (trackingcode)"}</td>
                <td className="px-4 py-4">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink">DE</span>
                    <span className="text-faint" aria-hidden="true">·</span>
                    <span className="text-mute">NL</span>
                    <RoadmapBadge status="binnenkort" locale={locale} />
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-line bg-paper/60 px-5 py-2.5 text-[11.5px] text-faint">
            {isDe
              ? "*Übliche Inlands-Laufzeit der Deutschen Post ab Abholung (Mo–Fr, 10:00 Uhr). Inkl. Druck (DIN 5008) & Fensterumschlag (DL bis 5 Seiten, C4 ab 6 Seiten)."
              : "*Gebruikelijke binnenlandse looptijd van Deutsche Post vanaf ophaling (ma–vr, 10:00 uur). Incl. print (DIN 5008) & vensterenvelop (DL t/m 5 pag., C4 vanaf 6 pag.)."}
          </p>
        </div>

        <div className="mx-auto mt-6 flex max-w-3xl items-start gap-3 rounded-[1.4rem] border border-mint/70 bg-mint/25 px-5 py-4">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-white text-mint-deep ring-1 ring-mint/60">
            <ShieldCheck className="size-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">{t("home.noSubTitle")}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{t("home.noSubText")}</p>
          </div>
        </div>

        <div className="mx-auto mt-6 flex max-w-3xl flex-col items-center justify-between gap-4 rounded-[1.4rem] border border-brand-200 bg-brand-50 px-6 py-5 sm:flex-row">
          <div>
            <p className="text-sm font-bold text-ink">{t("home.proTitle")}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-mute">{t("landing.planProDesc")}</p>
          </div>
          <Link
            href="/checkout#pro"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-brand-600 px-5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            {t("landing.planProCta")}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* ── Ervaringen ───────────────────────────────────────── */}
      <section id="ervaringen" className="wrap pb-16 sm:pb-24" aria-labelledby="exp-title">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="eyebrow">{t("home.expEyebrow")}</span>
          <h2 id="exp-title" className="mt-4 text-balance text-[clamp(1.85rem,3.5vw,2.75rem)] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
            {t("home.expTitle")}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-mute">{t("home.expText")}</p>
        </Reveal>

        <div className="mt-11 grid gap-6 lg:grid-cols-3">
          {experiences.map((item, index) => {
            const Icon = item.icon;
            return (
              <Reveal key={item.title} delay={index * 80}>
                <article className="cb-card cb-card-hover flex h-full !rounded-[1.5rem] flex-col p-7">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold tracking-[-0.015em] text-ink">{t(item.title)}</h3>
                  <p className="mt-1 text-[13px] font-semibold text-brand-700">{t(item.tag)}</p>
                  <p className="mt-3 text-sm leading-relaxed text-mute">{t(item.text)}</p>
                  <p className="mt-auto pt-5 text-[11px] font-medium uppercase tracking-wide text-faint">{t("home.expNote")}</p>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────── */}
      <Reveal>
        <section id="faq" className="wrap pb-16 sm:pb-24" aria-labelledby="faq-title">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <span className="eyebrow">{t("home.faqEyebrow")}</span>
            <h2 id="faq-title" className="mt-4 text-balance text-[clamp(1.85rem,3.5vw,2.6rem)] font-semibold leading-[1.15] tracking-[-0.03em] text-ink">
              {t("home.faqTitle")}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-mute">{t("home.faqText")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/faq"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-ink transition hover:border-ink"
              >
                {t("home.faqAll")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/support"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-sm font-semibold text-ink transition hover:border-ink"
              >
                {t("footer.support")}
              </Link>
            </div>
          </div>
          <div className="lg:col-span-8">
            <div className="grid gap-3">
              {faqs.map((item) => (
                <details key={item.q} className="cb-card group !rounded-[1.2rem] px-6 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {t(item.q)}
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600 transition group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-mute">{t(item.a)}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
      </Reveal>

      {/* ── Slot-CTA ─────────────────────────────────────────── */}
      <Reveal delay={60}>
        <section className="wrap pb-20 sm:pb-28">
        <div className="panel-dark relative overflow-hidden rounded-[2rem] px-8 py-16 text-center shadow-[0_36px_80px_-44px_#16151a99] sm:px-16">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#6f42ec]/35 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#db2777]/20 blur-3xl" aria-hidden="true" />
          <div className="relative flex justify-center">
            <BrandMark inverted />
          </div>
          <h2 className="relative mx-auto mt-6 max-w-2xl text-balance text-[clamp(1.8rem,3.4vw,2.65rem)] font-semibold leading-[1.14] tracking-[-0.03em] text-white">
            {t("home.finalTitle")}
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-base leading-relaxed text-white/70">{t("home.finalText")}</p>
          <Link
            href="/start"
            className="relative mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-[15px] font-semibold text-ink shadow-[0_14px_32px_-16px_#00000099] transition hover:-translate-y-px hover:bg-paper"
          >
            {t("home.finalCta")}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
      </Reveal>
    </>
  );
}
