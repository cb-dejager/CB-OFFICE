import type { Country } from "@/lib/types";

export type AddressParts = { street: string; postalCode: string; city: string };

/** Split an envelope street line into its street name and trailing house number. */
export function splitStreetAndHouseNumber(value: string): { streetName: string; houseNumber: string } {
  const line = value.trim().replace(/\s+/g, " ");
  const match = line.match(/^(.*?)\s+(\d+\s*[\p{L}]?(?:[-/]\s*[\p{L}\d-]+)?)$/u);
  if (!match) return { streetName: line, houseNumber: "" };
  return { streetName: match[1]!.trim(), houseNumber: match[2]!.trim() };
}

/** Keep the existing order/profile data model: house number remains on line one. */
export function joinStreetAndHouseNumber(streetName: string, houseNumber: string): string {
  return [streetName.trim(), houseNumber.trim()].filter(Boolean).join(" ").replace(/\s+/g, " ");
}

export function postalCodeIsPlausible(country: Country, postalCode: string): boolean {
  const value = postalCode.trim().toUpperCase();
  return country === "NL" ? /^\d{4}\s?[A-Z]{2}$/.test(value) : /^\d{5}$/.test(value);
}

export function normalizePostalCode(country: Country, postalCode: string): string {
  const value = postalCode.trim().toUpperCase();
  if (country === "NL") {
    const match = value.match(/^(\d{4})\s?([A-Z]{2})$/);
    return match ? `${match[1]} ${match[2]}` : value;
  }
  return value;
}
