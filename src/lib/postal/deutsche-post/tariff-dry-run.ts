import { dispatchDateWindow } from "@/lib/postal/schedule";
import { fetchProductsForDay } from "@/lib/postal/deutsche-post/products";
import { mapProviderCandidate, type MappingField } from "@/lib/postal/deutsche-post/provider-mapping";
import { validateTariffCandidate, type Shipment, type TariffValidationResult } from "@/lib/postal/deutsche-post/tariff-validation";

/** Exploratory only. The supplied ID is NOT an approved product or service mapping. */
export async function dryRunProduct(input: { apiKey: string; externalId: string; shipment: Shipment }, dependencies: { fetcher?: typeof fetch; clock?: () => Date } = {}): Promise<
  | { ok: false; reason: "missing_fields"; invalidFields: MappingField[]; referenceDay: string }
  | { ok: false; reason: "unreviewed_product" | "ambiguous_product"; referenceDay: string }
  | (TariffValidationResult & { referenceDay: string })
> {
  const clock = dependencies.clock ?? (() => new Date());
  const requestedAt = clock();
  const referenceDay = dispatchDateWindow(requestedAt).min;
  const products = await fetchProductsForDay(input.apiKey, referenceDay, dependencies.fetcher);
  // Match either documented alias, including conflicts: don't hide duplicates or
  // silently choose a different provider entry when the aliases disagree.
  const matches = products.filter((entry) => entry.extProductid === input.externalId || entry.ext_id === input.externalId);
  if (!matches.length) return { ok: false, reason: "unreviewed_product", referenceDay };
  if (matches.length !== 1) return { ok: false, reason: "ambiguous_product", referenceDay };
  const mapped = mapProviderCandidate(matches[0]!);
  if (!mapped.ok) return { ok: false, reason: "missing_fields", invalidFields: mapped.invalidFields, referenceDay };
  const result = validateTariffCandidate({ products: [mapped.candidate], reviewedExternalId: input.externalId, catalogueReferenceDay: referenceDay, retrievedAt: requestedAt, now: clock(), shipment: input.shipment });
  return { ...result, referenceDay };
}
