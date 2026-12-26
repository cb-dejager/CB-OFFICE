"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Archive, ChevronLeft, ChevronRight, LockKeyhole, Search } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import type { PaperlessDoc, PaperlessStatus } from "@/lib/paperless/archive";

type LoadState =
  | { kind: "loading" }
  | { kind: "unauthorized" }
  | { kind: "loaded"; status: PaperlessStatus };

export function PaperlessArchive() {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [queryInput, setQueryInput] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page) });
    if (submittedQuery) params.set("q", submittedQuery);

    fetch(`/api/paperless/documents?${params}`, { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setState({ kind: "unauthorized" });
          return;
        }
        if (!res.ok) {
          setState({ kind: "loaded", status: { configured: true, ok: false, reason: `http_${res.status}` } });
          return;
        }
        const status = (await res.json()) as PaperlessStatus;
        if (active) setState({ kind: "loaded", status });
      })
      .catch(() => {
        if (active) setState({ kind: "loaded", status: { configured: true, ok: false, reason: "network" } });
      });

    return () => {
      active = false;
    };
  }, [submittedQuery, page]);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(isDe ? "de-DE" : "nl-NL", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="eyebrow">
            <Archive className="mr-1.5 size-3.5 text-brand-600" aria-hidden="true" />
            Paperless-ngx
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-ink">
            {isDe ? "Archiv" : "Archief"}
          </h1>
          <p className="mt-1.5 text-sm text-mute">
            {isDe
              ? "Dokumente aus dem verbundenen Paperless-Archiv (nur lesend, Admin-Zugriff)."
              : "Documenten uit het gekoppelde Paperless-archief (alleen-lezen, beheerderstoegang)."}
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-xs font-semibold text-ink transition hover:border-ink"
        >
          <LockKeyhole className="size-3.5 text-brand-600" aria-hidden="true" />
          Admin
        </Link>
      </header>

      <form
        className="flex flex-col gap-2.5 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSubmittedQuery(queryInput.trim());
        }}
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder={isDe ? "Suche nach Titel oder Inhalt" : "Zoek op titel of inhoud"}
            aria-label={isDe ? "Suchen" : "Zoeken"}
            className="h-11 w-full rounded-full border border-line-strong bg-white pl-10 pr-4 text-sm text-ink placeholder:text-faint focus:border-brand-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center rounded-full bg-brand-600 px-6 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          {isDe ? "Suchen" : "Zoeken"}
        </button>
      </form>

      {state.kind === "loading" && (
        <div className="cb-card !rounded-[1.35rem] p-6 text-sm text-mute">
          {isDe ? "Archiv wird geladen…" : "Archief laden…"}
        </div>
      )}

      {state.kind === "unauthorized" && (
        <div className="cb-card !rounded-[1.35rem] p-6">
          <p className="text-sm font-semibold text-ink">
            {isDe ? "Administrator-Anmeldung erforderlich" : "Beheerderstoegang vereist"}
          </p>
          <p className="mt-1 text-sm text-mute">
            {isDe
              ? "Das Paperless-Archiv enthält unternehmensweite Dokumente und ist daher nur für angemeldete Administratoren sichtbar."
              : "Het Paperless-archief bevat documenten over de hele omgeving en is daarom alleen zichtbaar voor ingelogde beheerders."}
          </p>
          <Link
            href="/admin"
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-graphite px-5 text-sm font-semibold text-white transition hover:bg-[#2b2a32]"
          >
            <LockKeyhole className="size-4" aria-hidden="true" />
            {isDe ? "Zum Admin-Login" : "Naar beheerderslogin"}
          </Link>
        </div>
      )}

      {state.kind === "loaded" && !state.status.configured && (
        <div className="cb-card !rounded-[1.35rem] p-6 text-sm text-mute">
          {isDe
            ? "Das Archiv ist noch nicht verbunden. Bitte PAPERLESS_URL und PAPERLESS_TOKEN in der Serverumgebung hinterlegen."
            : "Het archief is nog niet gekoppeld. Stel PAPERLESS_URL en PAPERLESS_TOKEN in de serveromgeving in."}
        </div>
      )}

      {state.kind === "loaded" && state.status.configured && !state.status.ok && (
        <div className="cb-card !rounded-[1.35rem] border-rose-200 bg-rose-50/70 p-6 text-sm text-rose-800">
          {isDe
            ? "Das Archiv ist momentan nicht erreichbar. Bitte später erneut versuchen."
            : "Het archief is nu niet bereikbaar. Probeer het later opnieuw."}
        </div>
      )}

      {state.kind === "loaded" && state.status.configured && state.status.ok && (
        <>
          {state.status.results.length === 0 ? (
            <div className="cb-card !rounded-[1.35rem] p-6 text-sm text-mute">
              {isDe ? "Keine Dokumente gefunden." : "Geen documenten gevonden."}
            </div>
          ) : (
            <ul className="space-y-3">
              {state.status.results.map((doc: PaperlessDoc) => (
                <li key={doc.id} className="cb-card !rounded-[1.25rem] p-5">
                  <div className="font-semibold text-ink">{doc.title}</div>
                  <div className="mt-1 text-xs text-mute">
                    {[doc.correspondent, doc.documentType, formatDate(doc.created)].filter(Boolean).join(" · ")}
                  </div>
                  {doc.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {doc.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <nav
            className="flex items-center justify-center gap-4 pt-2"
            aria-label={isDe ? "Seitennavigation" : "Paginering"}
          >
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              {isDe ? "Zurück" : "Vorige"}
            </button>
            <span className="text-sm font-medium text-mute">
              {page} / {Math.max(1, Math.ceil(state.status.total / state.status.pageSize))}
            </span>
            <button
              type="button"
              disabled={page * state.status.pageSize >= state.status.total}
              onClick={() => setPage((current) => current + 1)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isDe ? "Weiter" : "Volgende"}
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
