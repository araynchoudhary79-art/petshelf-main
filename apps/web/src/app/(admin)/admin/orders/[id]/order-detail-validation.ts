export const REFUND_REASON_PRESETS = [
  "Customer cancellation",
  "Damaged in transit",
  "Item out of stock",
  "Return approved",
] as const;

export const MIN_REFUND_REASON_LENGTH = 5;
export const MAX_REFUND_REASON_LENGTH = 500;

export type RefundMode = "FULL" | "PARTIAL";

export type LedgerDirection = "DEBIT" | "CREDIT";

export type LedgerAccountType =
  | "CUSTOMER_PAYMENT"
  | "ESCROW_HOLDING"
  | "PLATFORM_COMMISSION"
  | "SELLER_PAYABLE"
  | "REFUND_OUTFLOW"
  | "SETTLEMENT_PAYOUT";

export interface LedgerEntryLike {
  direction: LedgerDirection;
  amountPaise: string | bigint | number;
}

export interface LedgerBalanceSummary {
  totalDebitsPaise: bigint;
  totalCreditsPaise: bigint;
  differencePaise: bigint;
  balanced: boolean;
}

export interface RefundValidationResult {
  valid: boolean;
  amountPaise?: bigint | undefined;
  trimmedReason: string;
  errors: {
    amount?: string | undefined;
    reason?: string | undefined;
  };
}

const NON_REFUNDABLE_SUB_ORDER_STATUSES = new Set(["PENDING_PAYMENT", "CANCELLED", "REFUNDED"]);

/**
 * Strictly parses a rupee string (e.g. "199.99") into integer BigInt paise
 * without IEEE 754 floating-point multiplication.
 */
export function parseRupeesToPaiseExact(raw: string): bigint | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const whole = BigInt(match[1] ?? "0");
  const fracStr = (match[2] ?? "").padEnd(2, "0");
  const frac = BigInt(fracStr);
  return whole * 100n + frac;
}

export function isSubOrderRefundable(status: string, remainingRefundablePaise: bigint): boolean {
  if (remainingRefundablePaise <= 0n) {
    return false;
  }
  return !NON_REFUNDABLE_SUB_ORDER_STATUSES.has(status);
}

export function validateRefundInput(params: {
  mode: RefundMode;
  partialAmountRupees: string;
  remainingRefundablePaise: bigint;
  reason: string;
}): RefundValidationResult {
  const errors: { amount?: string | undefined; reason?: string | undefined } = {};
  const trimmedReason = params.reason.trim();

  if (trimmedReason.length < MIN_REFUND_REASON_LENGTH) {
    errors.reason = `Refund reason must be at least ${MIN_REFUND_REASON_LENGTH} characters.`;
  } else if (trimmedReason.length > MAX_REFUND_REASON_LENGTH) {
    errors.reason = `Refund reason cannot exceed ${MAX_REFUND_REASON_LENGTH} characters.`;
  }

  let amountPaise: bigint | undefined;
  if (params.remainingRefundablePaise <= 0n) {
    errors.amount = "No refundable balance remains for this sub-order.";
  } else if (params.mode === "FULL") {
    amountPaise = params.remainingRefundablePaise;
  } else {
    const parsed = parseRupeesToPaiseExact(params.partialAmountRupees);
    if (parsed === null || parsed <= 0n) {
      errors.amount = "Enter a valid positive ₹ amount (up to 2 decimal places).";
    } else if (parsed > params.remainingRefundablePaise) {
      errors.amount = "Partial refund amount cannot exceed the remaining refundable balance.";
    } else {
      amountPaise = parsed;
    }
  }

  return {
    valid: Object.keys(errors).length === 0 && amountPaise !== undefined,
    ...(amountPaise !== undefined ? { amountPaise } : {}),
    trimmedReason,
    errors,
  };
}

export function computeLedgerBalance(entries: readonly LedgerEntryLike[]): LedgerBalanceSummary {
  let totalDebitsPaise = 0n;
  let totalCreditsPaise = 0n;

  for (const entry of entries) {
    const raw = entry.amountPaise;
    const amt = typeof raw === "bigint" ? raw : BigInt(String(raw).trim() || "0");
    if (entry.direction === "DEBIT") {
      totalDebitsPaise += amt;
    } else {
      totalCreditsPaise += amt;
    }
  }

  const differencePaise =
    totalDebitsPaise >= totalCreditsPaise
      ? totalDebitsPaise - totalCreditsPaise
      : totalCreditsPaise - totalDebitsPaise;

  return {
    totalDebitsPaise,
    totalCreditsPaise,
    differencePaise,
    balanced: totalDebitsPaise === totalCreditsPaise,
  };
}
