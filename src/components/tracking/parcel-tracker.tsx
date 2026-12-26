"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, LockKeyhole, PackageCheck, Search } from "lucide-react";
import { useI18n } from "@/i18n/provider";

type Carrier = "de" | "nl";

export function ParcelTracker() {
  const { locale } = useI18n();
  const isDe = locale === "de";
  const [carrier, setCarrier] = useState<Carrier>(isDe ? "de" : "nl");
  const [code, setCode] = useState("");
  const [postcode, setPostcode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const cleanedCode = code.replace(/\s+/g, "").toUpperCase();
    const cleanedZip = postcode.replace(/\s+/g, "").toUpperCase();

    if (cleanedCode.length < 6) {
      setError(
        isDe
          ? "Bitte gib eine gültige Sendungsnummer ein."
          : "Vul een geldige trackingcode in.",
      );
      return;
    }

    if (carrier === "nl") {
      if (!/^[1-9]\d{3}[A-Z]{2}$/.test(cleanedZip)) {
        setError(
          isDe
            ? "Für PostNL bitte die niederländische Postleitzahl (z. B. 1012AB) eingeben."
            : "Vul voor PostNL een geldige Nederlandse postcode in (bijv. 1012AB).",
        );
        return;
      }
      const target = `https://jouw.postnl.nl/track-and-trace/${encodeURIComponent(cleanedCode)}-NL-${encodeURIComponent(cleanedZip)}`;
      window.open(target, "_blank", "noopener,noreferrer");
      return;
    }

    const target = `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(cleanedCode)}`;
    window.open(target, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="cb-card !rounded-[1.5rem] p-6 sm:p-8">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={isDe ? "Versanddienstleister" : "Vervoerder"}>
          {(
            [
              { id: "de", label: "Deutsche Post / DHL" },
              { id: "nl", label: "PostNL" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={carrier === item.id}
              onClick={() => {
                setCarrier(item.id);
                setError(null);
              }}
              className={`inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold transition ${
                carrier === item.id
                  ? "bg-graphite text-white"
                  : "border border-line-strong bg-white text-ink-2 hover:border-ink hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="tracking-code" className="block text-sm font-semibold text-ink">
              {isDe ? "Sendungsnummer" : "Trackingcode"}
            </label>
            <input
              id="tracking-code"
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={carrier === "nl" ? "3SXXXX123456789" : "RR123456789DE"}
              className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-white px-4 text-sm text-ink placeholder:text-faint focus:border-brand-500 focus:outline-none"
            />
          </div>

          {carrier === "nl" && (
            <div>
              <label htmlFor="tracking-zip" className="block text-sm font-semibold text-ink">
                {isDe ? "Postleitzahl (NL)" : "Postcode (NL)"}
              </label>
              <input
                id="tracking-zip"
                type="text"
                value={postcode}
                onChange={(event) => setPostcode(event.target.value)}
                placeholder="1012AB"
                className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-white px-4 text-sm text-ink placeholder:text-faint focus:border-brand-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-semibold text-white transition hover:bg-brand-700 sm:w-auto"
          >
            <Search className="size-4" aria-hidden="true" />
            {isDe ? "Status beim Anbieter öffnen" : "Status openen bij vervoerder"}
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </button>
        </form>
      </div>

      <div className="cb-card flex flex-col items-start justify-between gap-4 !rounded-[1.5rem] p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <PackageCheck className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-bold text-ink">
              {isDe ? "Eigene PostAI-Bestellungen" : "Je eigen PostAI-bestellingen"}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-mute">
              {isDe
                ? "Geschützte Sendungsinformationen und Einlieferungsbelege findest du nach dem Login in deinen Bestellungen."
                : "Beveiligde verzendgegevens en statusupdates vind je na het inloggen bij je bestellingen."}
            </p>
          </div>
        </div>
        <Link
          href="/bestellingen"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-graphite px-4 text-xs font-semibold text-white transition hover:bg-[#2b2a32]"
        >
          <LockKeyhole className="size-3.5" aria-hidden="true" />
          {isDe ? "Zu Bestellungen" : "Naar bestellingen"}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
