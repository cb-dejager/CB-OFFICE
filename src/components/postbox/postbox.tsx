"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Car, Info, Mail, Plus, RefreshCw, Upload, type LucideIcon } from "lucide-react";
import { PickupNotice } from "@/components/postal/pickup-notice";
import { useI18n } from "@/i18n/provider";
import { useAgenda } from "@/components/agenda/agenda-provider";
import type { MessageKey } from "@/i18n/messages";
import { useAppUser } from "@/components/auth/app-session";
import { PasskeyPrompt } from "@/components/auth/passkey-prompt";
import { DashboardAgenda } from "@/components/agenda/dashboard-agenda";
import { LetterStatusBadge, OrderStatusBadge } from "@/components/status-badges";
import { Button, Card, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { useCollection } from "@/hooks/use-collection";
import { useProfile } from "@/hooks/use-profile";
import { formatDate } from "@/lib/format";
import { isProfileComplete } from "@/lib/profile/repository";
import type { LetterDto, OrderDto } from "@/lib/types";

type UploadDraft = { id: string; filename: string; createdAt: string };
type Collection = { status: "loading" | "ready" | "error"; items: unknown[]; reload: () => Promise<void> | void };

/** Everything a user kept, in one place. Actions stay on the pages the rows open. */
export function Postbox() {
  const { t, locale } = useI18n();
  const user = useAppUser();
  const demo = user?.email === "demo@postai.app";
  const { reminders } = useAgenda();
  const de = locale === "de";
  const letters = useCollection<LetterDto>("/api/letters");
  const uploads = useCollection<UploadDraft>("/api/letter-drafts");
  const orders = useCollection<OrderDto>("/api/orders");
  const { profile, status: profileStatus } = useProfile();
  const firstName = (user?.name ?? "").split(" ")[0];
  const profileNote: MessageKey | null = demo ? "dash.profileReminder" : profileStatus === "ready" && !isProfileComplete(profile) ? "prof.incomplete" : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow={firstName ? t("dash.greeting", { name: firstName }) : undefined}
        title={t("nav.myPost")}
        description={t("post.subtitle")}
      />

      <div className="panel-dark p-5 sm:p-6">
        <p className="flex items-center gap-2 text-xs font-semibold text-brand-300">
          <span className="size-2 rounded-full bg-accent-bright" aria-hidden />{de ? "Heute im Blick" : "Vandaag in beeld"}
        </p>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-5xl font-extrabold tracking-tight text-white tabular-nums">{reminders.length}</span>
          <span className="text-sm font-semibold text-white/70">{de ? "Fristen brauchen Aufmerksamkeit" : "termijnen vragen aandacht"}</span>
        </p>
        <div className="mt-5 grid gap-2 sm:flex">
          <LinkButton href="/start" variant="accent" icon={<Plus className="size-4" aria-hidden />}>{t("post.new")}</LinkButton>
          <Link href="/agenda" className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/25 px-5 text-sm font-semibold text-white transition hover:bg-white/10">{de ? "Termine ansehen" : "Agenda bekijken"}</Link>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-3">
        <Stat label={de ? "Gespeichert" : "Opgeslagen"} collection={letters} />
        <Stat label={de ? "Bestellt" : "Besteld"} collection={orders} />
        <Stat label="PDF" collection={uploads} />
      </dl>

      {profileNote && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-sm text-ink-2">
          <p className="flex items-start gap-2.5"><Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />{t(profileNote)}</p>
          {!demo && <Link href="/profiel" className="inline-flex items-center gap-1.5 font-bold text-accent-deep hover:underline">{t("dash.profileCta")}<ArrowRight className="size-3.5" aria-hidden /></Link>}
        </div>
      )}
      {!demo && <PasskeyPrompt />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3 text-sm">
        <PickupNotice />
        <Link href="/voertuigen" className="inline-flex items-center gap-2 font-semibold text-accent-deep hover:underline">
          <Car className="size-4" aria-hidden />
          {de ? "RDW-Fahrzeugmodul & APK-Erinnerungen" : "RDW-voertuigmodule & APK-herinneringen"}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <Section title={t("letters.title")} href="/brieven" collection={letters} empty="post.lettersEmpty">
          {letters.items.slice(0, 5).map((letter) => (
            <Row key={letter.id} href={`/brieven/${letter.id}`} initials={initials(letter.recipientName || letter.title)} title={letter.title || t("letters.untitled")}
              detail={[letter.recipientName, formatDate(letter.updatedAt, locale)].filter(Boolean).join(" · ")}>
              <LetterStatusBadge status={letter.status} />
            </Row>
          ))}
        </Section>
        <Section title={t("orders.title")} href="/bestellingen" collection={orders} empty="orders.emptyText">
          {orders.items.slice(0, 5).map((order) => (
            <Row key={order.id} href="/bestellingen" icon={Mail} title={order.snapshot.title}
              detail={`${formatDate(order.createdAt, locale)}${order.trackingCode ? ` · ${t("post.trackingAvailable")}` : ""}`}>
              <OrderStatusBadge status={order.status} />
            </Row>
          ))}
        </Section>
        <DashboardAgenda />
        <Section title={t("post.uploads")} href="/brief-upload" linkLabel={t("post.uploadsCta")} collection={uploads} empty="post.uploadsEmpty" note={t("post.uploadsNote")}>
          {uploads.items.slice(0, 5).map((upload) => (
            <Row key={upload.id} href={`/brief-upload?draft=${upload.id}`} icon={Upload} title={upload.filename} detail={formatDate(upload.createdAt, locale)} />
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, href, linkLabel, collection, empty, note, children }: {
  title: string; href: string; linkLabel?: string; collection: Collection; empty: MessageKey; note?: string; children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Card className="min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line pb-3">
        <h2 className="font-bold tracking-tight text-ink">{title}</h2>
        <Link href={href} className="inline-flex min-h-8 items-center gap-1 text-[13px] font-semibold text-accent-deep hover:underline">{linkLabel ?? t("dash.viewAll")}<ArrowRight className="size-3.5" aria-hidden /></Link>
      </div>
      {collection.status === "loading" ? (
        <div className="mt-4 space-y-3" aria-busy="true"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-11" /></div>
      ) : collection.status === "error" ? (
        <div role="alert" className="space-y-3 py-4 text-sm text-mute">
          <p>{t("post.loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={() => void collection.reload()} icon={<RefreshCw className="size-3.5" aria-hidden />}>{t("common.retry")}</Button>
        </div>
      ) : collection.items.length === 0 ? (
        <p className="py-4 text-sm leading-relaxed text-mute">{t(empty)}</p>
      ) : (
        <>
          <ul className="divide-y divide-line">{children}</ul>
          {note && <p className="border-t border-line pt-3 text-xs leading-relaxed text-mute">{note}</p>}
        </>
      )}
    </Card>
  );
}

function Stat({ label, collection }: { label: string; collection: Collection }) {
  return (
    <div className="cb-card flex flex-col-reverse p-3.5 sm:p-4">
      <dt className="truncate text-xs font-semibold text-mute">{label}</dt>
      <dd className="text-2xl font-extrabold tracking-tight text-ink tabular-nums">{collection.status === "ready" ? collection.items.length : "–"}</dd>
    </div>
  );
}

function initials(name: string | null | undefined): string {
  return (name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "CB";
}

function Row({ href, icon: Icon, initials, title, detail, children }: { href: string; icon?: LucideIcon; initials?: string; title: string; detail: string; children?: ReactNode }) {
  return (
    <li>
      <Link href={href} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 rounded-xl py-3.5 transition hover:bg-paper sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-2">
        <span className="row-span-2 grid size-10 place-items-center rounded-full bg-accent-soft text-xs font-extrabold text-accent-deep sm:row-span-1" aria-hidden>{Icon ? <Icon className="size-4" /> : initials}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-ink">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-mute">{detail}</span>
        </span>
        {children && <span className="col-start-2 sm:col-start-3">{children}</span>}
      </Link>
    </li>
  );
}
