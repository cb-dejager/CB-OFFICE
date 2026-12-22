/** One-minute base, exponential retries, and a six-hour maximum retry interval. */
export const ORDER_CONFIRMATION_RETRY_BASE_MS = 60 * 1000;
export const ORDER_CONFIRMATION_RETRY_MAX_MS = 6 * 60 * 60 * 1000;

export function orderConfirmationRetryDelayMs(attempt: number): number {
  const normalizedAttempt = Number.isFinite(attempt)
    ? Math.max(1, Math.trunc(attempt))
    : 1;
  const exponent = Math.min(normalizedAttempt - 1, 16);
  return Math.min(
    ORDER_CONFIRMATION_RETRY_BASE_MS * 2 ** exponent,
    ORDER_CONFIRMATION_RETRY_MAX_MS,
  );
}

/** Signed-in purchasers use their account email; guest orders use the validated sender email. */
export function resolveOrderConfirmationRecipient(input: {
  userId: string | null;
  guestSessionId: string | null;
  accountEmail?: string | null;
  guestSenderEmail?: string | null;
}): string | null {
  if (input.userId) return input.accountEmail?.trim() || null;
  if (input.guestSessionId) return input.guestSenderEmail?.trim() || null;
  return null;
}
