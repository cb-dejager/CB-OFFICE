import { REFERRAL_CREDIT_CENTS } from "@/lib/pricing";

export type VoucherKind = "fixed" | "percent" | "referral" | "credit";

export interface VoucherDefinition {
  code: string;
  kind: VoucherKind;
  /** Euro cents for fixed/referral/credit, percentage (1-100) for percent. */
  value: number;
  minOrderCents?: number;
  labelNl: string;
  labelDe: string;
  expiresAt?: string;
}

export type VoucherValidationResult =
  | {
      valid: true;
      code: string;
      kind: VoucherKind;
      discountCents: number;
      labelNl: string;
      labelDe: string;
      isPreview: boolean;
    }
  | {
      valid: false;
      reason: "invalid" | "expired" | "min_order" | "disabled";
      minOrderCents?: number;
    };

const PREVIEW_VOUCHERS: readonly VoucherDefinition[] = [
  {
    code: "NIEUWJAAR2027",
    kind: "percent",
    value: 10,
    labelNl: "10% nieuwjaarskorting (t/m 31 jan)",
    labelDe: "10 % Neujahrsrabatt (bis 31. Jan.)",
  },
  {
    code: "WELKOM10",
    kind: "percent",
    value: 10,
    labelNl: "10% welkomstkorting",
    labelDe: "10 % Willkommensrabatt",
  },
  {
    code: "VRIEND250",
    kind: "referral",
    value: REFERRAL_CREDIT_CENTS,
    labelNl: "Referral-tegoed (€2,50)",
    labelDe: "Empfehlungsguthaben (2,50 €)",
  },
  {
    code: "GUTHABEN5",
    kind: "credit",
    value: 500,
    minOrderCents: 495,
    labelNl: "€5,00 Gutschein / Guthaben",
    labelDe: "5,00 € Gutschein / Guthaben",
  },
];

function parseConfiguredVouchers(): VoucherDefinition[] | null {
  const raw = process.env.POSTAI_VOUCHER_CODES?.trim();
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
      .map((entry): VoucherDefinition | null => {
        const code = typeof entry.code === "string" ? entry.code.trim().toUpperCase() : "";
        const kind = entry.kind;
        const value = typeof entry.value === "number" ? Math.floor(entry.value) : 0;
        if (
          !code ||
          !/^[A-Z0-9_-]{3,32}$/.test(code) ||
          (kind !== "fixed" && kind !== "percent" && kind !== "referral" && kind !== "credit") ||
          value <= 0 ||
          (kind === "percent" && value > 100)
        ) {
          return null;
        }
        return {
          code,
          kind,
          value,
          minOrderCents: typeof entry.minOrderCents === "number" ? Math.max(0, Math.floor(entry.minOrderCents)) : undefined,
          labelNl: typeof entry.labelNl === "string" ? entry.labelNl : code,
          labelDe: typeof entry.labelDe === "string" ? entry.labelDe : code,
          expiresAt: typeof entry.expiresAt === "string" ? entry.expiresAt : undefined,
        };
      })
      .filter((item): item is VoucherDefinition => item !== null);
  } catch {
    return null;
  }
}

/**
 * Validates a Gutscheincode, referral code, or credit code against configured
 * server-side definitions (`POSTAI_VOUCHER_CODES`).
 *
 * In non-production (or when `POSTAI_DEMO_VOUCHERS=1`), sample codes are
 * enabled so the calculator & preview flow can be tested immediately.
 */
export function validateVoucherCode(
  rawCode: string,
  subtotalCents: number,
  now: Date = new Date(),
): VoucherValidationResult {
  const code = rawCode.trim().toUpperCase();
  if (!code || !/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return { valid: false, reason: "invalid" };
  }

  const configured = parseConfiguredVouchers();
  const allowPreview = configured === null && (process.env.NODE_ENV !== "production" || process.env.POSTAI_DEMO_VOUCHERS === "1");
  const catalog = configured ?? (allowPreview ? PREVIEW_VOUCHERS : null);
  if (!catalog) {
    return { valid: false, reason: "disabled" };
  }

  const match = catalog.find((item) => item.code === code);
  if (!match) return { valid: false, reason: "invalid" };

  if (match.expiresAt) {
    const expiry = new Date(match.expiresAt);
    if (!Number.isNaN(expiry.getTime()) && expiry.getTime() < now.getTime()) {
      return { valid: false, reason: "expired" };
    }
  }

  const safeSubtotal = Math.max(0, Math.floor(subtotalCents));
  if (match.minOrderCents && safeSubtotal < match.minOrderCents) {
    return { valid: false, reason: "min_order", minOrderCents: match.minOrderCents };
  }

  const rawDiscount =
    match.kind === "percent"
      ? Math.round((safeSubtotal * match.value) / 100)
      : match.value;

  return {
    valid: true,
    code: match.code,
    kind: match.kind,
    discountCents: Math.max(0, Math.min(safeSubtotal, rawDiscount)),
    labelNl: match.labelNl,
    labelDe: match.labelDe,
    isPreview: allowPreview,
  };
}
