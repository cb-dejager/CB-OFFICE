"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, LoaderCircle, MapPin } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import type { Country } from "@/lib/types";
import { joinStreetAndHouseNumber, splitStreetAndHouseNumber, type AddressParts } from "@/lib/postal/address-format";

type Suggestion = AddressParts;
type LookupState = "idle" | "loading" | "success" | "empty" | "error";

/** Country-aware, editable address fields with server-proxied, privacy-minimized suggestions. */
export function AddressLookupFields({
  idPrefix,
  country,
  value,
  onChange,
  disabled = false,
  required = true,
}: {
  idPrefix: string;
  country: Country;
  value: AddressParts;
  onChange: (next: AddressParts) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  const { t } = useI18n();
  const split = splitStreetAndHouseNumber(value.street);
  const houseNumber = split.houseNumber;
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [lookupState, setLookupState] = useState<LookupState>("idle");
  const onChangeRef = useRef(onChange);
  const currentRef = useRef({ country, value, houseNumber, streetName: split.streetName });
  const lastLookupRef = useRef("");

  useEffect(() => {
    onChangeRef.current = onChange;
    currentRef.current = { country, value, houseNumber, streetName: split.streetName };
  }, [country, houseNumber, onChange, split.streetName, value]);

  useEffect(() => {
    const current = currentRef.current;
    const normalizedPostcode = current.value.postalCode.trim();
    const normalizedHouse = current.houseNumber.trim();
    const street = current.streetName.trim();
    const ready = current.country === "NL"
      ? /^\d{4}\s?[A-Z]{2}$/i.test(normalizedPostcode) && /^\d{1,5}\s*[A-Z]?(?:[-/][\w-]+)?$/i.test(normalizedHouse)
      : /^\d{5}$/.test(normalizedPostcode) && street.length >= 3 && /^\d{1,5}\s*[A-Z]?(?:[-/][\w-]+)?$/i.test(normalizedHouse);

    if (disabled || !ready) {
      setSuggestions([]);
      setLookupState("idle");
      return;
    }

    const lookupKey = current.country === "NL"
      ? `NL|${normalizedPostcode.toUpperCase().replace(/\s+/g, "")}|${normalizedHouse.toUpperCase()}`
      : `DE|${normalizedPostcode}|${street.toLocaleLowerCase("de-DE")}`;
    if (lastLookupRef.current === lookupKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      lastLookupRef.current = lookupKey;
      setLookupState("loading");
      setSuggestions([]);
      try {
        const params = new URLSearchParams({ country: current.country, postalCode: normalizedPostcode });
        if (current.country === "NL") params.set("houseNumber", normalizedHouse);
        else params.set("street", street);
        const response = await fetch(`/api/postal/address-lookup?${params.toString()}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("address lookup unavailable");
        const body = await response.json() as { results?: unknown };
        const results = Array.isArray(body.results) ? body.results.filter(isSuggestion) : [];
        if (controller.signal.aborted) return;
        if (!results.length) {
          setLookupState("empty");
          return;
        }
        if (results.length === 1) {
          const result = results[0]!;
          onChangeRef.current({
            street: joinStreetAndHouseNumber(result.street, currentRef.current.houseNumber),
            postalCode: result.postalCode,
            city: result.city,
          });
          setLookupState("success");
          return;
        }
        setSuggestions(results);
        setLookupState("success");
      } catch {
        if (!controller.signal.aborted) setLookupState("error");
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [country, disabled, value.postalCode, split.streetName, houseNumber]);

  function updateStreetName(streetName: string) {
    onChange({ ...value, street: joinStreetAndHouseNumber(streetName, houseNumber) });
  }

  function updateHouseNumber(next: string) {
    onChange({ ...value, street: joinStreetAndHouseNumber(split.streetName, next) });
  }

  function chooseSuggestion(suggestion: Suggestion) {
    onChange({
      street: joinStreetAndHouseNumber(suggestion.street, houseNumber),
      postalCode: suggestion.postalCode,
      city: suggestion.city,
    });
    setSuggestions([]);
    setLookupState("success");
  }

  const sourceLink = country === "NL" ? "https://www.pdok.nl/pdok-locatieserver" : "https://www.openplzapi.org/en/";
  const attribution = country === "NL"
    ? <Link href={sourceLink} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">PDOK · Kadaster</Link>
    : <span className="inline-flex flex-wrap items-center gap-x-1"><Link href={sourceLink} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">OpenPLZ</Link><span>·</span><Link href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">© OpenStreetMap</Link><span>·</span><Link href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">ODbL</Link></span>;

  return <fieldset className="postal-address-fields space-y-3" disabled={disabled}>
    {country === "NL" ? <>
      <AddressInput id={`${idPrefix}-postcode`} label={t("address.lookup.postcode")} value={value.postalCode} onChange={(postalCode) => onChange({ ...value, postalCode })} autoComplete="postal-code" required={required} maxLength={12} />
      <AddressInput id={`${idPrefix}-house-number`} label={t("address.lookup.houseNumber")} value={houseNumber} onChange={updateHouseNumber} autoComplete="address-line2" required={required} maxLength={24} />
    </> : <>
      <AddressInput id={`${idPrefix}-postcode`} label={t("address.lookup.postcode")} value={value.postalCode} onChange={(postalCode) => onChange({ ...value, postalCode })} autoComplete="postal-code" required={required} maxLength={12} />
      <AddressInput id={`${idPrefix}-street`} label={t("address.lookup.street")} value={split.streetName} onChange={updateStreetName} autoComplete="address-line1" required={required} maxLength={160} />
      <AddressInput id={`${idPrefix}-house-number`} label={t("address.lookup.houseNumber")} value={houseNumber} onChange={updateHouseNumber} autoComplete="address-line2" required={required} maxLength={24} />
    </>}
    {country === "NL" && <AddressInput id={`${idPrefix}-street`} label={t("address.lookup.street")} value={split.streetName} onChange={updateStreetName} autoComplete="address-line1" required={required} maxLength={160} />}
    <AddressInput id={`${idPrefix}-city`} label={t("address.lookup.city")} value={value.city} onChange={(city) => onChange({ ...value, city })} autoComplete="address-level2" required={required} maxLength={160} />

    {lookupState !== "idle" && <p role="status" aria-live="polite" className="flex items-center gap-2 text-xs leading-relaxed text-mute">
      {lookupState === "loading" ? <><LoaderCircle className="size-3.5 animate-spin" aria-hidden />{t("address.lookup.loading")}</> : null}
      {lookupState === "success" ? <><Check className="size-3.5 text-emerald-700" aria-hidden />{t("address.lookup.success")}</> : null}
      {lookupState === "empty" ? <><MapPin className="size-3.5" aria-hidden />{t("address.lookup.empty")}</> : null}
      {lookupState === "error" ? <><MapPin className="size-3.5" aria-hidden />{t("address.lookup.failed")}</> : null}
    </p>}

    {suggestions.length > 1 && <div className="space-y-2 rounded-xl border border-line bg-paper p-3">
      <p className="text-xs font-semibold text-ink">{t("address.lookup.choose")}</p>
      <ul className="grid gap-2">
        {suggestions.map((suggestion, index) => <li key={`${suggestion.postalCode}-${suggestion.street}-${suggestion.city}-${index}`}>
          <button type="button" onClick={() => chooseSuggestion(suggestion)} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-left text-sm text-ink transition hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            {suggestion.street} · {suggestion.postalCode} {suggestion.city}
          </button>
        </li>)}
      </ul>
    </div>}

    <p className="text-[11px] leading-relaxed text-mute">
      {t(country === "NL" ? "address.lookup.privacyNL" : "address.lookup.privacyDE")} {attribution}. {t("address.lookup.verify")}
    </p>
  </fieldset>;
}

function AddressInput({ id, label, value, onChange, autoComplete, required, maxLength }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  required: boolean;
  maxLength: number;
}) {
  return <label htmlFor={id} className="block space-y-1.5 text-sm font-semibold text-ink">
    <span>{label}{required ? " *" : ""}</span>
    <input id={id} type="text" value={value} required={required} autoComplete={autoComplete} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} className="guest-text-input min-h-11 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-normal outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15" />
  </label>;
}

function isSuggestion(value: unknown): value is Suggestion {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.postalCode === "string" && typeof item.street === "string" && typeof item.city === "string";
}
