/**
 * Cost model for an indicative quote, NOT a carrier tariff or customer price.
 * Costs are net cents, VAT and rates are basis points (10,000 = 100%).
 * Never use without reviewed costs, destination/product/weight and tariff validity.
 */
export interface QuoteInputs {
  postageCents: number;
  productionCents: number;
  operationsCents: number;
  paymentFixedCents: number;
  paymentRateBps: number;
  vatBps: number;
  targetMarginBps: number;
}

export function minimumGrossQuoteCents(input: QuoteInputs): number {
  for (const value of Object.values(input)) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Invalid quote input");
  }
  if (input.paymentRateBps >= 10_000 || input.targetMarginBps >= 10_000 || input.vatBps > 10_000) {
    throw new RangeError("Invalid quote rate");
  }
  // Margin is measured against revenue excluding VAT; card fees are charged on gross.
  const b = BigInt(10000);
  const vatFactor = b + BigInt(input.vatBps);
  const denominator = (b - BigInt(input.targetMarginBps)) * b - BigInt(input.paymentRateBps) * vatFactor;
  if (denominator <= BigInt(0)) throw new RangeError("No finite price for these rates");
  const fixedCosts = BigInt(input.postageCents) + BigInt(input.productionCents) + BigInt(input.operationsCents) + BigInt(input.paymentFixedCents);
  const numerator = fixedCosts * b * vatFactor;
  const cents = (numerator + denominator - BigInt(1)) / denominator;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Quote too large");
  return Number(cents);
}
