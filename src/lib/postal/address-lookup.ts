import { z } from "zod";
import type { Country } from "@/lib/types";
import { normalizePostalCode, splitStreetAndHouseNumber } from "@/lib/postal/address-format";

export type PostalAddressSuggestion = { postalCode: string; street: string; city: string };

const MAX_RESPONSE_BYTES = 256 * 1024;
const providerText = z.string().trim().min(1).max(160);
const pdokAddress = z.object({
  postcode: z.unknown().optional(),
  straatnaam: z.unknown().optional(),
  huisnummer: z.unknown().optional(),
  huisletter: z.unknown().optional(),
  huisnummertoevoeging: z.unknown().optional(),
  woonplaatsnaam: z.unknown().optional(),
}).passthrough();
const openPlzStreet = z.object({
  name: z.string().trim().min(1).max(160),
  postalcode: z.string().trim().min(1).max(20),
  locality: z.string().trim().min(1).max(160),
}).passthrough();

function fieldText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) throw new Error("address_lookup_response_too_large");
  if (!response.body) return JSON.parse(await response.text()) as unknown;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("address_lookup_response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const text = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), size).toString("utf8");
  return JSON.parse(text) as unknown;
}

function deduplicate(items: PostalAddressSuggestion[]): PostalAddressSuggestion[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.postalCode.toUpperCase()}|${item.street.toLowerCase()}|${item.city.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

/**
 * Dutch address completion from PDOK's public Locatieserver.
 * Only postcode + house number are requested; names, e-mail, phone and document
 * content are never sent. The caller must still let the user verify the result.
 */
export async function lookupDutchAddress(postalCode: string, houseNumber: string, fetcher: typeof fetch = fetch): Promise<PostalAddressSuggestion[]> {
  const normalizedPostcode = postalCode.replace(/\s+/g, "").toUpperCase();
  const normalizedHouseNumber = houseNumber.trim().replace(/\s+/g, "").toUpperCase();
  const number = normalizedHouseNumber.match(/^(\d{1,5})(.*)$/);
  if (!/^\d{4}[A-Z]{2}$/.test(normalizedPostcode) || !number) return [];

  const url = new URL("https://api.pdok.nl/bzk/locatieserver/search/v3_1/free");
  url.searchParams.set("q", `postcode:${normalizedPostcode} AND huisnummer:${number[1]}`);
  url.searchParams.set("fq", "type:adres");
  url.searchParams.set("rows", "8");
  url.searchParams.set("fl", "postcode,straatnaam,huisnummer,huisletter,huisnummertoevoeging,woonplaatsnaam");
  const response = await fetcher(url, { headers: { Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("address_lookup_provider_unavailable");
  const body = await readBoundedJson(response);
  const docs = (body as { response?: { docs?: unknown } } | null)?.response?.docs;
  if (!Array.isArray(docs)) return [];

  const suggestions = docs.flatMap((raw) => {
    const parsed = pdokAddress.safeParse(raw);
    if (!parsed.success) return [];
    const item = parsed.data;
    const itemPostcode = fieldText(item.postcode).replace(/\s+/g, "").toUpperCase();
    const itemNumber = fieldText(item.huisnummer).replace(/\s+/g, "");
    const itemLetter = fieldText(item.huisletter).replace(/\s+/g, "");
    const itemAddition = fieldText(item.huisnummertoevoeging).replace(/\s+/g, "");
    if (itemPostcode !== normalizedPostcode || itemNumber !== number[1]) return [];
    // If the visitor supplied a suffix, avoid suggesting a different unit.
    const requestedSuffix = number[2]!.replace(/^[-/]*/, "");
    const actualSuffix = `${itemLetter}${itemAddition}`.toUpperCase();
    if (requestedSuffix && !actualSuffix.startsWith(requestedSuffix)) return [];
    const street = fieldText(item.straatnaam);
    const city = fieldText(item.woonplaatsnaam);
    if (!street || !city) return [];
    return [{ postalCode: normalizePostalCode("NL", fieldText(item.postcode)), street, city }];
  });
  return deduplicate(suggestions);
}

/**
 * German street/postcode completion from OpenPLZ API (OpenStreetMap-derived,
 * ODbL data). The house number is deliberately not sent upstream.
 */
export async function lookupGermanAddress(postalCode: string, street: string, fetcher: typeof fetch = fetch): Promise<PostalAddressSuggestion[]> {
  const normalizedPostcode = postalCode.trim();
  const splitStreet = splitStreetAndHouseNumber(street);
  const normalizedStreet = (splitStreet.houseNumber ? splitStreet.streetName : street.trim()).replace(/\s+/g, " ");
  if (!/^\d{5}$/.test(normalizedPostcode) || normalizedStreet.length < 3 || normalizedStreet.length > 100) return [];
  const url = new URL("https://openplzapi.org/de/Streets");
  url.searchParams.set("postalCode", normalizedPostcode);
  url.searchParams.set("name", normalizedStreet);
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "15");
  const response = await fetcher(url, { headers: { Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("address_lookup_provider_unavailable");
  const body = await readBoundedJson(response);
  if (!Array.isArray(body)) return [];
  const suggestions = body.flatMap((raw) => {
    const parsed = openPlzStreet.safeParse(raw);
    if (!parsed.success || parsed.data.postalcode !== normalizedPostcode) return [];
    return [{
      postalCode: parsed.data.postalcode,
      street: parsed.data.name,
      city: parsed.data.locality,
    }];
  });
  return deduplicate(suggestions);
}

export async function lookupPostalAddress(input: {
  country: Country;
  postalCode: string;
  street?: string;
  houseNumber?: string;
}, fetcher: typeof fetch = fetch): Promise<PostalAddressSuggestion[]> {
  return input.country === "NL"
    ? lookupDutchAddress(input.postalCode, input.houseNumber ?? "", fetcher)
    : lookupGermanAddress(input.postalCode, input.street ?? "", fetcher);
}

/** Validate and normalize provider rows at the HTTP boundary. */
export function isSafeAddressSuggestion(value: unknown): value is PostalAddressSuggestion {
  const parsed = z.object({ postalCode: providerText, street: providerText, city: providerText }).safeParse(value);
  return parsed.success;
}
