"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { detectAddressCountry, formatAddressBlock, parseAddressBlock, splitPostalCity, type ParsedAddress } from "@/lib/address";
import { AddressLookupFields } from "@/components/postal/address-lookup-fields";
import type { Country } from "@/lib/types";

export type RecipientAddressValue = ParsedAddress;

/** Recipient block with country-aware address completion and a paste-friendly fallback. */
export function RecipientAddress({
  idPrefix,
  label,
  value,
  onChange,
  disabled = false,
  className = "",
  country: initialCountry = "DE",
}: {
  idPrefix: string;
  label: string;
  value: RecipientAddressValue;
  onChange: (next: RecipientAddressValue) => void;
  disabled?: boolean;
  className?: string;
  country?: Country;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [country, setCountry] = useState<Country>(initialCountry);
  const [pasteMode, setPasteMode] = useState(false);
  const parsedDraft = parseAddressBlock(draft);
  const postalCity = splitPostalCity(parsedDraft.line2);
  const empty = !value.name.trim() && !value.line1.trim() && !value.line2.trim();

  function startEditing() {
    setDraft(formatAddressBlock(value));
    setCountry(detectAddressCountry(value.line2) ?? country);
    setPasteMode(false);
    setEditing(true);
  }

  function save() {
    onChange(parseAddressBlock(draft));
    setEditing(false);
  }

  function cancel() {
    setEditing(false);
  }

  function updateAddress(address: { street: string; postalCode: string; city: string }) {
    setDraft(formatAddressBlock({
      ...parsedDraft,
      line1: address.street,
      line2: [address.postalCode, address.city].filter(Boolean).join(" "),
    }));
  }

  return (
    <div className={className}>
      <Field
        label={label}
        htmlFor={editing ? undefined : `${idPrefix}-edit`}
        hint={editing ? t("field.recipientAddressHint") : undefined}
      >
        {editing ? (
          <div className="space-y-3 rounded-[1.1rem] border border-accent/35 bg-white p-3 shadow-[0_14px_34px_-26px_#6f42ec66]">
            <Field label={t("field.fullName")} htmlFor={`${idPrefix}-name`}>
              <Input
                id={`${idPrefix}-name`}
                value={parsedDraft.name}
                maxLength={200}
                onChange={(event) => setDraft(formatAddressBlock({ ...parsedDraft, name: event.target.value }))}
              />
            </Field>
            <Field label={t("field.country")} htmlFor={`${idPrefix}-country`}>
              <Select id={`${idPrefix}-country`} value={country} onChange={(event) => setCountry(event.target.value as Country)}>
                <option value="NL">{t("common.country.NL")}</option>
                <option value="DE">{t("common.country.DE")}</option>
              </Select>
            </Field>
            <AddressLookupFields
              idPrefix={`${idPrefix}-address`}
              country={country}
              required={false}
              value={{ street: parsedDraft.line1, postalCode: postalCity.postalCode, city: postalCity.city }}
              onChange={updateAddress}
            />
            <button type="button" onClick={() => setPasteMode((visible) => !visible)} aria-expanded={pasteMode} className="text-xs font-semibold text-accent underline underline-offset-2">
              {t("address.lookup.pasteAddress")}
            </button>
            {pasteMode && <Textarea
              id={`${idPrefix}-input`}
              rows={4}
              value={draft}
              maxLength={700}
              autoFocus
              placeholder={t("field.recipientAddressPlaceholder")}
              onChange={(event) => {
                const next = event.target.value;
                setDraft(next);
                const detected = detectAddressCountry(parseAddressBlock(next).line2);
                if (detected) setCountry(detected);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  save();
                }
              }}
            />}
            <div className="flex flex-wrap gap-2">
              <Button id={`${idPrefix}-save`} size="sm" onClick={save} icon={<Check className="h-4 w-4" aria-hidden="true" />}>
                {t("common.save")}
              </Button>
              <Button id={`${idPrefix}-cancel`} size="sm" variant="outline" onClick={cancel} icon={<X className="h-4 w-4" aria-hidden="true" />}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-[1.1rem] border border-line bg-white px-4 py-3">
            <div id={`${idPrefix}-display`} className="min-h-[3.25rem] min-w-0 flex-1 text-sm leading-relaxed">
              {empty ? (
                <p className="text-mute">{t("field.recipientAddressEmpty")}</p>
              ) : (
                <>
                  {value.name.trim() ? <p className="font-semibold text-ink">{value.name.trim()}</p> : null}
                  {value.line1.trim() ? <p className="text-ink-2">{value.line1.trim()}</p> : null}
                  {value.line2.trim() ? <p className="text-ink-2">{value.line2.trim()}</p> : null}
                </>
              )}
            </div>
            <button
              type="button"
              id={`${idPrefix}-edit`}
              onClick={startEditing}
              disabled={disabled}
              aria-label={t("field.recipientEdit")}
              title={t("field.recipientEdit")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-strong bg-paper text-ink-2 transition hover:border-ink hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </Field>
    </div>
  );
}
